import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, In } from 'typeorm';
import { Member } from '../entities/member.entity';
import { MemberDocument } from '../entities/member-document.entity';
import { MemberConsent } from '../entities/consent-log.entity';
import { ConsentType, CONSENT_TYPE_VALUES } from '../entities/consent-type.enum';
import { GrantConsentDto } from '../dto/grant-consent.dto';
import { RevokeConsentDto } from '../dto/revoke-consent.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';

@Injectable()
export class ConsentsService {
  constructor(
    @InjectRepository(MemberConsent)
    private readonly consentRepository: Repository<MemberConsent>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
    @InjectRepository(Member)
    private readonly memberRepository: Repository<Member>,
    @InjectRepository(MemberDocument)
    private readonly documentRepository: Repository<MemberDocument>,
  ) {}

  private async requireMemberOrganization(memberId: string): Promise<string> {
    let organizationId = await this.tenantContextService.getCurrentOrganizationId();
    if (!organizationId) {
      const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
      if (!requestedOrgId) {
        throw new NotFoundException('Organization context not found');
      }
      organizationId = await this.tenantContextService.requireOrganizationAccess(requestedOrgId);
    }

    const owned = await this.memberRepository.existsBy({ id: memberId, organization_id: organizationId });
    if (!owned) throw new NotFoundException('Member not found');
    return organizationId;
  }

  /**
   * Single legal write path for consent grants.
   *
   * Appends a new row with is_given = true. NEVER updates an existing row.
   * The consent event is written to the outbox inside the same transaction.
   */
  async grant(
    memberId: string,
    dto: GrantConsentDto,
  ): Promise<MemberConsent> {
    const organizationId = await this.requireMemberOrganization(memberId);

    return this.dataSource.transaction(async (manager) => {
      if (dto.document_id != null) {
        const owned = await manager.getRepository(MemberDocument).existsBy({
          id: dto.document_id, organization_id: organizationId, member_id: memberId,
        });
        if (!owned) throw new NotFoundException('Document not found');
      }

      const repo = manager.getRepository(MemberConsent);

      const consent = repo.create({
        organization_id: organizationId,
        member_id: memberId,
        consent_type: dto.consent_type,
        is_given: dto.is_given,
        given_at: new Date(dto.given_at),
        expires_at: dto.expires_at ? new Date(dto.expires_at) : null,
        document_id: dto.document_id ?? null,
        version: dto.version ?? null,
      });

      const saved = await repo.save(consent);

      // Emit consent event inside the same transaction (GDPR audit trail)
      await this.outboxService.saveEventEnvelope(
        'MemberConsentGiven.v1',
        'v1',
        organizationId,
        {
          consentId: saved.id,
          memberId,
          consentType: dto.consent_type,
          givenAt: dto.given_at,
          expiresAt: dto.expires_at ?? null,
        },
        memberId,
        undefined,
        manager,
      );

      return saved;
    });
  }

  /**
   * Single legal write path for consent revocation.
   *
   * Appends a new row with is_given = false, revoked_at, revocation_reason.
   * NEVER updates an existing row.
   * The revocation event is written to the outbox inside the same transaction.
   */
  async revoke(
    memberId: string,
    dto: RevokeConsentDto,
  ): Promise<MemberConsent> {
    const organizationId = await this.requireMemberOrganization(memberId);

    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(MemberConsent);

      // Pre-check: verify there's an active grant to revoke
      const currentStatus = await this.getCurrentStatusInternal(
        manager,
        organizationId,
        memberId,
        dto.consent_type,
      );
      if (!currentStatus || !currentStatus.is_given) {
        throw new NotFoundException(
          `No active grant found for consent type "${dto.consent_type}" on this member`,
        );
      }

      const consent = repo.create({
        organization_id: organizationId,
        member_id: memberId,
        consent_type: dto.consent_type,
        is_given: false,
        given_at: currentStatus.given_at,
        revoked_at: new Date(dto.revoked_at),
        revocation_reason: dto.revocation_reason ?? null,
      });

      const saved = await repo.save(consent);

      // Emit revocation event inside the same transaction
      await this.outboxService.saveEventEnvelope(
        'MemberConsentRevoked.v1',
        'v1',
        organizationId,
        {
          consentId: saved.id,
          memberId,
          consentType: dto.consent_type,
          revokedAt: dto.revoked_at,
          reason: dto.revocation_reason ?? null,
        },
        memberId,
        undefined,
        manager,
      );

      return saved;
    });
  }

  /**
   * Get the current status for a (member, consent_type) pair.
   * Returns the latest row by created_at, or null if no consent record exists.
   */
  async getCurrentStatus(
    memberId: string,
    consentType: ConsentType,
  ): Promise<MemberConsent | null> {
    const organizationId = await this.requireMemberOrganization(memberId);
    const status = await this.consentRepository.findOne({
      where: {
        organization_id: organizationId,
        member_id: memberId,
        consent_type: consentType,
      },
      order: { created_at: 'DESC' },
    });
    if (status) await this.hideUnownedDocumentReferences([status], organizationId, memberId);
    return status;
  }

  /**
   * Get current status for all consent types for a member.
   */
  async getAllCurrentStatuses(
    memberId: string,
  ): Promise<Record<string, MemberConsent | null>> {
    const organizationId = await this.requireMemberOrganization(memberId);
    const result: Record<string, MemberConsent | null> = {};

    for (const type of CONSENT_TYPE_VALUES) {
      result[type] = await this.consentRepository.findOne({
        where: {
          organization_id: organizationId,
          member_id: memberId,
          consent_type: type,
        },
        order: { created_at: 'DESC' },
      });
    }

    await this.hideUnownedDocumentReferences(
      Object.values(result).filter((row): row is MemberConsent => row !== null),
      organizationId,
      memberId,
    );
    return result;
  }

  /**
   * List all consent rows for a member (full ledger history).
   */
  async findAll(memberId: string): Promise<MemberConsent[]> {
    const organizationId = await this.requireMemberOrganization(memberId);
    const rows = await this.consentRepository.find({
      where: {
        organization_id: organizationId,
        member_id: memberId,
      },
      order: { created_at: 'DESC' },
    });
    await this.hideUnownedDocumentReferences(rows, organizationId, memberId);
    return rows;
  }

  // Older consent rows may reference documents attached before the ownership check.
  private async hideUnownedDocumentReferences(
    rows: MemberConsent[],
    organizationId: string,
    memberId: string,
  ): Promise<void> {
    const ids = [...new Set(rows.flatMap((row) => row.document_id ? [row.document_id] : []))];
    if (ids.length === 0) return;

    const owned = await this.documentRepository.find({
      select: { id: true },
      where: { id: In(ids), organization_id: organizationId, member_id: memberId },
    });
    const ownedIds = new Set(owned.map((document) => document.id));
    for (const row of rows) {
      if (row.document_id && !ownedIds.has(row.document_id)) row.document_id = null;
    }
  }

  /**
   * Internal helper to query current status inside a running transaction.
   */
  private async getCurrentStatusInternal(
    manager: EntityManager,
    organizationId: string,
    memberId: string,
    consentType: ConsentType,
  ): Promise<MemberConsent | null> {
    const repo = manager.getRepository(MemberConsent);
    return repo.findOne({
      where: {
        organization_id: organizationId,
        member_id: memberId,
        consent_type: consentType,
      },
      order: { created_at: 'DESC' },
    });
  }
}
