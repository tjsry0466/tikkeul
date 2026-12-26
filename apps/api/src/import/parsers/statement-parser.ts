import type { RawTable } from '../loader/file-loader';

export type AccountKind = 'credit_card' | 'check_card' | 'bank' | 'other';

/** 파서가 내는 공통 형식. 원본 행은 담지 않는다(카드·계좌번호가 섞일 수 있다). */
export interface ParsedTransaction {
  /** 승인(거래) 시각. 파서가 KST 로 해석해 넘긴다. */
  occurredAt: Date;
  /** 원 단위 정수. 나간 돈은 음수, 들어온 돈·취소는 양수. */
  amount: number;
  merchantRaw: string;
  memo?: string;
  approvalNo?: string;
  installmentMonths?: number;
  isCancel: boolean;
  /** 결제수단이 섞인 파일에서 이 거래의 결제수단 이름. */
  accountName?: string;
  /** 원본 서비스가 붙인 분류. 예: '지출/식비'. */
  sourceCategory?: string;
  /** 원본 표의 행 번호(0부터) — 디버깅용. */
  sourceRow: number;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  /** 파일에 적힌 합계(있을 때). 파싱 합계와 대조한다. */
  statementTotal?: number;
  /** 파일에 월별·분류별 합계가 있을 때 거래 합과 대조한 결과. */
  monthlyChecks?: MonthlyCheck[];
}

/** 월 하나를 대조한 결과. mismatched 에는 어긋난 분류 이름만 담는다. */
export interface MonthlyCheck {
  month: string;
  checked: number;
  mismatched: string[];
}

/**
 * 카드사·은행 양식 하나당 구현 1개(전략 패턴).
 * 새 양식 = 이 인터페이스를 구현한 클래스 1개 + parsers/index.ts 에 한 줄.
 */
export interface StatementParser {
  /** 'hyundai-card-approval-v1' 처럼 기관·양식·버전. import_batches.parser_key 로 남는다. */
  readonly key: string;
  readonly label: string;
  readonly accountKinds: readonly AccountKind[];
  canParse(table: RawTable): boolean;
  /** allTables 는 같은 파일의 모든 시트 — 합계가 다른 시트에 있는 양식이 쓴다. */
  parse(table: RawTable, allTables?: readonly RawTable[]): ParseResult;
  /** true 면 결제수단을 고르지 않고 올린다. 거래마다 accountName 을 채워야 한다. */
  readonly multiAccount?: boolean;
}

export const STATEMENT_PARSERS = Symbol('STATEMENT_PARSERS');
