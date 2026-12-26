import officeCrypto from 'officecrypto-tool';
import * as XLSX from 'xlsx';
import { PasswordRequiredError, WrongPasswordError } from './errors';
import { extractSpreadsheet } from './zip';

/** 파일 형식만 푼 결과 — 시트마다 문자열 표 하나. 열의 뜻은 모른다. */
export interface RawTable {
  sheetName: string;
  rows: string[][];
}

export { PasswordRequiredError, WrongPasswordError };

/**
 * 엑셀·csv 파일을 문자열 표로 바꾼다.
 * - 엑셀 하나를 담은 zip(뱅크샐러드 내보내기 메일) → 먼저 꺼낸다.
 * - 암호 걸린 xlsx(CFB 컨테이너) → 비밀번호로 푼다.
 * - 확장자만 .xls 인 HTML 표 → SheetJS 가 HTML 로 읽는다.
 * - csv 는 EUC-KR(cp949) 로 내려받는 은행이 많아 UTF-8 이 깨지면 949 로 다시 읽는다.
 */
export async function loadTables(buf: Buffer, fileName: string, password?: string): Promise<RawTable[]> {
  let data = (await extractSpreadsheet(buf, password)) ?? buf;
  // isEncrypted 는 CFB(OLE) 컨테이너가 아니면 예외를 던진다 — HTML·csv·일반 xlsx(zip)는 먼저 걸러낸다.
  if (isCfb(data) && officeCrypto.isEncrypted(data)) {
    if (!password) throw new PasswordRequiredError();
    try {
      data = await officeCrypto.decrypt(data, { password });
    } catch (e) {
      if (e instanceof Error && /password/i.test(e.message)) throw new WrongPasswordError();
      throw e;
    }
  }

  const wb = fileName.toLowerCase().endsWith('.csv') ? readCsv(data) : XLSX.read(data, { type: 'buffer', cellDates: false });
  return wb.SheetNames.map((name) => ({
    sheetName: name,
    rows: (XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: '' }) ?? []).map((r) =>
      r.map((c) => String(c ?? '').trim()),
    ),
  }));
}

const CFB_MAGIC = Buffer.from('d0cf11e0a1b11ae1', 'hex');

function isCfb(data: Buffer): boolean {
  return data.length >= 512 && data.subarray(0, 8).equals(CFB_MAGIC);
}

function readCsv(data: Buffer): XLSX.WorkBook {
  const utf8 = data.toString('utf8');
  if (!utf8.includes('�')) return XLSX.read(utf8.replace(/^﻿/, ''), { type: 'string' });
  return XLSX.read(new TextDecoder('euc-kr').decode(data), { type: 'string' });
}
