import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, FindOneOptions, Repository } from 'typeorm';
import { LocalIdCounter } from '../entities/local-id-counter.entity';

@Injectable()
export class LocalIdService {
  constructor(
    @InjectRepository(LocalIdCounter)
    private readonly counterRepository: Repository<LocalIdCounter>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Generate the next unique local_id for a given organization.
   * Uses a transaction with row-level locking to prevent race conditions.
   */
  async nextLocalId(organizationId: string, outerManager?: EntityManager): Promise<number> {
    const allocate = async (manager: EntityManager) => {
      const repo = manager.getRepository(LocalIdCounter);

      const lockedCounter: FindOneOptions<LocalIdCounter> = {
        where: { organization_id: organizationId },
        lock: { mode: 'pessimistic_write' },
      };
      let counter = await repo.findOne(lockedCounter);

      if (!counter) {
        // No row was available to lock. Let the organization index arbitrate first use.
        await repo.createQueryBuilder().insert()
          .values({ organization_id: organizationId, last_local_id: 0 })
          .onConflict('("organization_id") DO NOTHING')
          .execute();
        counter = await repo.findOneOrFail(lockedCounter);
      }

      counter.last_local_id += 1;
      await repo.save(counter);

      return counter.last_local_id;
    };
    return outerManager ? allocate(outerManager) : this.dataSource.transaction(allocate);
  }
}
