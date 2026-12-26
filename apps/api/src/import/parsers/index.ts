import { BanksaladParser } from './banksalad.parser';
import type { StatementParser } from './statement-parser';

/**
 * 등록된 양식 파서. 실제 명세서 파일을 받으면 기관마다 하나씩 추가한다.
 * 순서대로 canParse 를 물어 처음 true 인 파서를 쓴다.
 */
export const ALL_PARSERS: StatementParser[] = [new BanksaladParser()];
