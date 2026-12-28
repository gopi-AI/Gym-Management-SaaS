import { DataSource } from 'typeorm';
import { AppDataSource } from '../../../data-source';
import { PaymentGatewayPort, UnavailablePaymentGateway } from '../payment-gateway.port';
import { ProviderRestoreAdmissionService } from '../provider-restore-admission.service';
import { cutoverAccount, cutoverKeys } from './cutover-egress';
import { ConfigService } from '@nestjs/config';
import { MembershipDiscount } from '../../../memberships/entities/membership-discount.entity';
import { MembershipsService } from '../../../memberships/services/memberships.service';
import { OutboxService } from '../../../shared/outbox/outbox.service';
import { TenantContextService } from '../../../shared/tenant/tenant-context.service';
import { CreditNote } from '../../entities/credit-note.entity';
import { InvoiceItem } from '../../entities/invoice-item.entity';
import { TaxLine } from '../../entities/tax-line.entity';
import { TaxRate } from '../../entities/tax-rate.entity';
import { InvoicesService } from '../invoices.service';
import { PaymentMethodsService } from '../payment-methods.service';
import { PaymentsService } from '../payments.service';
import { ProviderDispatchService } from '../provider-dispatch.service';
import { TaxRatesService } from '../tax-rates.service';
import { WebhookEventProcessor } from '../webhook-event.processor';
import { Membership } from '../../../memberships/entities/membership.entity';
import { MembershipHistory } from '../../../memberships/entities/membership-history.entity';
import { MembershipPlan } from '../../../memberships/entities/membership-plan.entity';
import { OutboxEntity } from '../../../shared/outbox/outbox.entity';
import { Invoice } from '../../entities/invoice.entity';
import { InvoiceNumberCounter } from '../../entities/invoice-number-counter.entity';
import { Payment } from '../../entities/payment.entity';
import { PaymentMethod } from '../../entities/payment-method.entity';
import { WebhookEvent } from '../../entities/webhook-event.entity';
import { GatewayWebhookService } from '../gateway-webhook.service';
import { InvoiceNumberService } from '../invoice-number.service';

export const cutoverWebhookSecret = 'whsec_cutover_fixture';
type Cohort = keyof typeof cutoverKeys;

function config(cohort: Cohort) {
  return new ConfigService({ STRIPE_ACCOUNT_ID: cutoverAccount, STRIPE_ENVIRONMENT: 'test',
    STRIPE_SECRET_KEY: cutoverKeys[cohort], STRIPE_WEBHOOK_SECRET: cutoverWebhookSecret });
}

export function cutoverServices(writer: DataSource, org: string, actor: string, cohort: Cohort,
  gateway: PaymentGatewayPort, admission?: ProviderRestoreAdmissionService) {
  const settings = config(cohort);
  const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
  const tenant = { getCurrentOrganizationId: async () => org, getCurrentUserId: async () => actor } as TenantContextService;
  const outbox = new OutboxService(repo(OutboxEntity));
  const invoices = new InvoicesService(repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
    writer, tenant, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer), new TaxRatesService(repo(TaxRate), tenant));
  const dispatcher = new ProviderDispatchService(writer, settings, gateway, admission);
  const payments = new PaymentsService(repo(Payment), repo(Invoice), writer, tenant, outbox, invoices,
    new PaymentMethodsService(repo(PaymentMethod), tenant, undefined as never), gateway, dispatcher, settings);
  const memberships = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
    repo(MembershipDiscount), writer, tenant, outbox, invoices, payments);
  return { memberships, intake: new GatewayWebhookService(settings, repo(WebhookEvent)),
    worker: new WebhookEventProcessor(writer, payments) };
}

export { config as cutoverProviderConfig };

async function workerMain() {
  const [cohort, label, org, actor] = process.argv.slice(2);
  if (process.env.WP04C3_CUTOVER !== '1' || process.env.DB_HOST !== '127.0.0.1' ||
      !/^wp04c3_cutover_[a-z]+_\d+$/.test(process.env.DB_DATABASE ?? '') ||
      !['old', 'next'].includes(cohort) || !label.startsWith('cutover_worker_') || !process.send) {
    throw new Error('Cutover child requires disposable PostgreSQL and parent IPC');
  }
  const writer = await new DataSource({ ...AppDataSource.options,
    extra: { application_name: label, statement_timeout: 14000, connectionTimeoutMillis: 3000 } }).initialize();
  try {
    // The worker consumes signed receipts only. It starts with no provider transport.
    const service = cutoverServices(writer, org, actor, cohort as Cohort, new UnavailablePaymentGateway());
    const processed = await service.worker.processBatch(1);
    process.send({ processed });
  } finally {
    await writer.destroy();
    process.disconnect?.();
  }
}

if (require.main === module) {
  void workerMain().catch(error => {
    console.error(error);
    process.exitCode = 1;
    if (process.connected) process.disconnect?.();
  });
}
