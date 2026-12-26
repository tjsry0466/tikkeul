import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { LedgerService } from './ledger.service';

interface NewRuleBody {
  pattern: string;
  matchType?: 'contains' | 'regex';
  categoryId: number;
  priority?: number;
  direction?: 'in' | 'out';
  minAmount?: number;
  maxAmount?: number;
  book?: string;
  sourcePrefix?: string;
  counterBook?: string;
}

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

  @Patch('accounts/:id/book')
  setBook(@Param('id', ParseIntPipe) id: number, @Body() body: { book: string }) {
    return this.ledger.setBook(id, body.book);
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
  createRule(@Body() body: NewRuleBody) {
    return this.ledger.createRule({
      pattern: body.pattern,
      matchType: body.matchType ?? 'contains',
      categoryId: body.categoryId,
      priority: body.priority ?? 0,
      direction: body.direction ?? null,
      minAmount: body.minAmount ?? null,
      maxAmount: body.maxAmount ?? null,
      book: body.book ?? null,
      sourcePrefix: body.sourcePrefix ?? null,
      counterBook: body.counterBook ?? null,
    });
  }

  @Delete('rules/:id')
  deleteRule(@Param('id', ParseIntPipe) id: number) {
    return this.ledger.deleteRule(id);
  }

  @Get('transactions')
  listTransactions(@Query('month') month: string, @Query('book') book?: string) {
    return this.ledger.listTransactions(month, book);
  }

  @Patch('transactions/:id/category')
  setCategory(@Param('id', ParseIntPipe) id: number, @Body() body: { categoryId: number | null; saveRule?: boolean }) {
    return this.ledger.setCategory(id, body.categoryId, body.saveRule ?? false);
  }

  @Get('reports/monthly')
  monthlyReport(@Query('month') month: string, @Query('book') book?: string) {
    return this.ledger.monthlyReport(month, book);
  }
}
