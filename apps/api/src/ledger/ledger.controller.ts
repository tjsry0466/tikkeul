import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { LedgerService } from './ledger.service';

@Controller()
export class LedgerController {
  constructor(private readonly ledger: LedgerService) {}

  @Get('accounts')
  listAccounts() {
    return this.ledger.listAccounts();
  }

  @Post('accounts')
  createAccount(@Body() body: { name: string; kind: 'credit_card' | 'check_card' | 'bank'; institution: string }) {
    return this.ledger.createAccount({ name: body.name, kind: body.kind, institution: body.institution });
  }

  @Get('categories')
  listCategories() {
    return this.ledger.listCategories();
  }

  @Get('rules')
  listRules() {
    return this.ledger.listRules();
  }

  @Post('rules')
  createRule(@Body() body: { pattern: string; matchType?: 'contains' | 'regex'; categoryId: number; priority?: number }) {
    return this.ledger.createRule({
      pattern: body.pattern,
      matchType: body.matchType ?? 'contains',
      categoryId: body.categoryId,
      priority: body.priority ?? 0,
    });
  }

  @Delete('rules/:id')
  deleteRule(@Param('id', ParseIntPipe) id: number) {
    return this.ledger.deleteRule(id);
  }

  @Get('transactions')
  listTransactions(@Query('month') month: string) {
    return this.ledger.listTransactions(month);
  }

  @Patch('transactions/:id/category')
  setCategory(@Param('id', ParseIntPipe) id: number, @Body() body: { categoryId: number | null; saveRule?: boolean }) {
    return this.ledger.setCategory(id, body.categoryId, body.saveRule ?? false);
  }

  @Get('reports/monthly')
  monthlyReport(@Query('month') month: string) {
    return this.ledger.monthlyReport(month);
  }
}
