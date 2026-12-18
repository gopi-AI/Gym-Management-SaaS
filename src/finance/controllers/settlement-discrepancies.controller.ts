import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { RequirePermissions } from '../../shared/auth/permissions.guard';
import { QuerySettlementDiscrepancyDto, ResolveSettlementDiscrepancyDto } from '../dto/settlement-discrepancy.dto';
import { SettlementDiscrepanciesService } from '../services/settlement-discrepancies.service';

@Controller('v1/finance/settlement-discrepancies')
export class SettlementDiscrepanciesController {
  constructor(private readonly discrepancies: SettlementDiscrepanciesService) {}

  @Get()
  @RequirePermissions({ resource: 'finance', action: 'reconciliation-read' })
  findAll(@Query() query: QuerySettlementDiscrepancyDto) {
    return this.discrepancies.findAll(query);
  }

  @Get(':id')
  @RequirePermissions({ resource: 'finance', action: 'reconciliation-read' })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.discrepancies.findOne(id);
  }

  @Post(':id/resolution')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ resource: 'finance', action: 'reconciliation-resolve' })
  resolve(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('idempotency-key') key: string | undefined, @Body() dto: ResolveSettlementDiscrepancyDto) {
    return this.discrepancies.resolve(id, key, dto);
  }
}
