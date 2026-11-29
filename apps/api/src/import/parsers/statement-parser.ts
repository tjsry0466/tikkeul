import type { RawTable } from '../loader/file-loader';

export type AccountKind = 'credit_card' | 'check_card' | 'bank';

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
  /** 원본 표의 행 번호(0부터) — 디버깅용. */
  sourceRow: number;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  /** 파일에 적힌 합계(있을 때). 파싱 합계와 대조한다. */
  statementTotal?: number;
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
  parse(table: RawTable): ParseResult;
}

export const STATEMENT_PARSERS = Symbol('STATEMENT_PARSERS');
