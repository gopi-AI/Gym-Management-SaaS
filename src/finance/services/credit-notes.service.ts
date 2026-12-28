import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { CreditNote } from '../entities/credit-note.entity';
import { CreateCreditNoteDto } from '../dto/create-credit-note.dto';
import { QueryCreditNoteDto } from '../dto/query-credit-note.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { InvoicesService } from './invoices.service';
import {
  CREDIT_NOTE_STATUS,
  FINANCE_EVENT_TYPES,
  FINANCE_EVENT_VERSION,
  INVOICE_STATUS,
  toMoney,
  toMoneyInput,
} from '../finance.constants';
import { canonical, greaterThan, maximum, minimum, MoneyIntegrityError, parseMoney, subtract, zero } from '../money';

/**
 * Structural mirror of `CreditNoteIssuedPayload` in
 * `packages/contracts/src/events/finance.events.ts`.
 */
interface CreditNoteIssuedPayloadShape extends Record<string, unknown> {
  creditNoteId: string;
  invoiceId: string;
  netAmount: string;
  taxAmount: string;
  grossAmount: string;
  reason: string;
  issuedDate: string;
  status: string;
}

/**
 * P3-02 — credit notes against invoices (`docs/phase3-scoping-plan.md` §2).
 *
 * A credit note attaches to an INVOICE, not a payment: the invoice is reduced
 * without money moving. It therefore has no gateway involvement and no `pending`
 * state — it is `issued` when written.
 *
 * ## Model A: the invoice status is never rewritten (§15 Q5 ruling)
 *
 * A fully credited invoice is NOT transitioned to a `credited` state.
 * `VALID_INVOICE_TRANSITIONS` and `voidInvoice()`'s paid guard are untouched, and
 * the credit is expressed in exactly one place: the invoice's **derived**
 * outstanding balance, which `InvoicesService` computes as
 * `total_amount - paid - credited`. That keeps Phase 1 behaviour and its tests
 * intact and preserves the derived-balance pattern the finance module already uses.
 *
 * ## Tax reversal: the credit note carries its own breakdown (§15 Q5 ruling)
 *
 * `FINANCE_TAX_LINES` is **never written to and never changed** by a credit note.
 * It is the immutable audit record of the tax applied to each invoice line.
 * Instead the credit note stores its own `net_amount` / `tax_amount` /
 * `gross_amount`, targeting the invoice's own applied tax ratio cumulatively
 * within the net and tax balances still available on that invoice.
 */
@Injectable()
export class CreditNotesService {
  private readonly logger = new Logger(CreditNotesService.name);

  constructor(
    @InjectRepository(CreditNote)
    private readonly creditNoteRepository: Repository<CreditNote>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
    private readonly invoicesService: InvoicesService,
  ) {}

  /** Authorized organization, mirroring InvoicesService.resolveAuthorizedOrg. */
  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  /**
   * Total already credited against an invoice, counting only credit notes that
   * still stand. A `voided` credit note no longer reduces the balance, so it must
   * not consume any of the creditable amount either.
   */
  private static async creditedBalances(
    manager: EntityManager,
    organizationId: string,
    invoiceId: string,
  ): Promise<{ gross: string; net: string; tax: string }> {
    const balances = await manager
      .getRepository(CreditNote)
      .createQueryBuilder('creditNote')
      .select('COALESCE(SUM(creditNote.gross_amount), 0)', 'gross')
      .addSelect('COALESCE(SUM(creditNote.net_amount), 0)', 'net')
      .addSelect('COALESCE(SUM(creditNote.tax_amount), 0)', 'tax')
      .where('creditNote.organization_id = :organizationId', { organizationId })
      .andWhere('creditNote.invoice_id = :invoiceId', { invoiceId })
      .andWhere('creditNote.status = :status', { status: CREDIT_NOTE_STATUS.ISSUED })
      .getRawOne<{ gross: string; net: string; tax: string }>();
    if (!balances) throw new MoneyIntegrityError('Issued credit totals unavailable');
    return balances;
  }

  /**
   * Split a gross credit into its net and tax parts using the invoice's OWN
   * applied tax ratio (`invoiceTaxAmount / invoiceTotalAmount`).
   *
   * Reading the ratio off the invoice rather than looking up a tax rate means the
   * reversal cannot disagree with what was actually charged: the invoice is the
   * record of what was applied. It also needs no rate lookup, so a credit note
   * still works against an invoice raised under a rate that has since been
   * changed, deleted or expired — which a live rate lookup would get wrong.
   *
   * Rounding is applied ONCE to the tax part and `net` is DERIVED from it, so
   * `net + tax === gross` exactly and the
   * `CHK_finance_credit_notes_amounts_balance` constraint is always satisfiable.
   * Same discipline as `computeLineTax`.
   */
  static splitCredit(
    amount: string,
    invoiceTaxAmount: string,
    invoiceTotalAmount: string,
  ): { net: string; tax: string } {
    // WP-04C2-P1-C1 (GAP-C): identical POLICY to the previous implementation — the
    // credit's tax share is the invoice's own applied ratio, rounded once, with the
    // net derived from it — but the multiplication and division are now exact. The
    // ratio used to be computed as `Number(gross) * Number(tax) / Number(total)` in
    // binary floating point before rounding.
    const gross = parseMoney(toMoney(amount), 'credit amount');
    const total = parseMoney(invoiceTotalAmount, 'invoice total');
    const tax = parseMoney(invoiceTaxAmount, 'invoice tax');

    // No tax was applied (every untaxed / Phase 1 invoice): the credit is all net.
    if (!greaterThan(total, zero()) || !greaterThan(tax, zero())) {
      return { net: canonical(gross), tax: toMoney(0) };
    }

    const taxPart = canonical(gross.times(tax).dividedBy(total));
    // A ratio can round the tax part above the credit itself on a very small credit
    // against a heavily-taxed invoice; clamping keeps gross = net + tax true.
    const clampedTax = greaterThan(parseMoney(taxPart, 'credit tax'), gross) ? canonical(gross) : taxPart;
    return { net: canonical(subtract(gross, parseMoney(clampedTax, 'credit tax'))), tax: clampedTax };
  }

  /**
   * Issue a credit note against an invoice (`POST /v1/invoices/{id}/credit-notes`).
   *
   * One transaction on a row-locked invoice:
   *   1. load the invoice scoped to the authorized org, `FOR UPDATE`;
   *   2. reject a voided invoice — it owes nothing, so there is nothing to credit;
   *   3. recompute the issued net, tax and gross balances under the invoice lock;
   *   4. reject anything exceeding the un-credited balance;
   *   5. bound the cumulative pro-rata target by the remaining net and tax;
   *   6. insert the credit note as `issued`;
   *   7. enqueue `CreditNoteIssued.v1` on the same transaction.
   *
   * The invoice's `status` is deliberately NOT touched (Model A). The credit
   * becomes visible through the derived outstanding balance instead.
   */
  async create(invoiceId: string, dto: CreateCreditNoteDto): Promise<CreditNote> {
    const organizationId = await this.resolveAuthorizedOrg();
    const amount = toMoneyInput(dto.amount);
    const grossCredit = parseMoney(amount, 'credit amount');
    if (grossCredit.lte(0)) throw new BadRequestException('Credit amount must be positive');

    // A queued writer reads issued notes after acquiring the invoice lock.
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const invoice = await this.invoicesService.loadInvoiceForUpdate(
        manager,
        invoiceId,
        organizationId,
      );

      await InvoicesService.assertNoUnresolvedProviderIntent(manager, invoice);

      if (invoice.status === INVOICE_STATUS.CLOSED_NO_CHARGE) {
        throw new BadRequestException('A closed no-charge invoice cannot be credited');
      }
      if (invoice.status === INVOICE_STATUS.VOID) {
        throw new BadRequestException('A voided invoice cannot be credited');
      }

      const credited = await CreditNotesService.creditedBalances(
        manager,
        organizationId,
        invoiceId,
      );
      const invoiceGross = parseMoney(invoice.total_amount, 'invoice total');
      const invoiceTax = parseMoney(invoice.tax_amount, 'invoice tax');
      const invoiceNet = parseMoney(invoice.subtotal, 'invoice subtotal');
      const creditedGross = parseMoney(credited.gross, 'credited gross');
      const creditedNet = parseMoney(credited.net, 'credited net');
      const creditedTax = parseMoney(credited.tax, 'credited tax');
      const remainingGross = invoiceGross.minus(creditedGross);
      const remainingTax = invoiceTax.minus(creditedTax);
      const remainingNet = invoiceNet.minus(creditedNet);

      if (creditedGross.isZero() && creditedNet.isZero() && creditedTax.isZero() && invoiceGross.lte(0)) {
        throw new BadRequestException('Invoice has already been fully credited');
      }
      if (!invoiceNet.plus(invoiceTax).eq(invoiceGross) || creditedNet.lt(0) || creditedTax.lt(0) ||
          !creditedNet.plus(creditedTax).eq(creditedGross) ||
          remainingGross.lt(0) || remainingNet.lt(0) || remainingTax.lt(0)) {
        this.logger.error({ code: 'credit_note_reconciliation_required', organizationId, invoiceId: invoice.id });
        throw new MoneyIntegrityError('Invoice credit balances require reconciliation');
      }
      if (remainingGross.isZero()) {
        throw new BadRequestException('Invoice has already been fully credited');
      }
      if (greaterThan(grossCredit, remainingGross)) {
        throw new BadRequestException(
          `Credit amount ${amount} exceeds the un-credited balance ${canonical(remainingGross)}`,
        );
      }

      const cumulativeTarget = CreditNotesService.splitCredit(
        canonical(creditedGross.plus(grossCredit)),
        invoice.tax_amount,
        invoice.total_amount,
      );
      const desiredTax = parseMoney(cumulativeTarget.tax, 'cumulative credit tax').minus(creditedTax);
      // Both bounds coincide on the final credit, including after historical rounding.
      const minimumTax = maximum(zero(), grossCredit.minus(remainingNet));
      const maximumTax = minimum(grossCredit, remainingTax);
      const tax = minimum(maximum(minimumTax, desiredTax), maximumTax);
      const issuedDate = dto.issued_date ? new Date(dto.issued_date) : new Date();
      const repository = manager.getRepository(CreditNote);

      const creditNote = await repository.save(
        repository.create({
          organization_id: organizationId,
          invoice_id: invoice.id,
          reason: dto.reason,
          net_amount: canonical(grossCredit.minus(tax)),
          tax_amount: canonical(tax),
          // net + tax by construction, so the stored gross is exactly what the
          // invoice's outstanding balance is reduced by.
          gross_amount: amount,
          issued_date: issuedDate,
          status: CREDIT_NOTE_STATUS.ISSUED,
        }),
      );

      const payload: CreditNoteIssuedPayloadShape = {
        creditNoteId: creditNote.id,
        invoiceId: invoice.id,
        netAmount: creditNote.net_amount,
        taxAmount: creditNote.tax_amount,
        grossAmount: creditNote.gross_amount,
        reason: creditNote.reason,
        issuedDate: creditNote.issued_date.toISOString(),
        status: creditNote.status,
      };

      await this.outboxService.saveEventEnvelope(
        FINANCE_EVENT_TYPES.CREDIT_NOTE_ISSUED, // docs/event-contracts.md §CreditNoteIssued.v1
        FINANCE_EVENT_VERSION,
        organizationId,
        payload,
        invoice.id, // correlationId = invoice id (money trail of that invoice)
        undefined,
        manager, // transaction-scoped: atomic with the credit-note row
      );

      return creditNote;
    });
  }

  /** Paginated, tenant-scoped credit-note list (newest first). */
  async findAll(query: QueryCreditNoteDto): Promise<{
    data: CreditNote[];
    total: number;
    page: number;
    limit: number;
  }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 20;

    const where: Record<string, unknown> = { organization_id: organizationId };
    if (query.invoice_id) where.invoice_id = query.invoice_id;
    if (query.status) where.status = query.status;

    const [data, total] = await this.creditNoteRepository.findAndCount({
      where,
      order: { issued_date: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<CreditNote> {
    const organizationId = await this.resolveAuthorizedOrg();
    const creditNote = await this.creditNoteRepository.findOne({
      where: { id, organization_id: organizationId },
    });
    if (!creditNote) throw new NotFoundException('Credit note not found');
    return creditNote;
  }
}
