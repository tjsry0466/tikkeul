import { configure, ERR_ENCRYPTED, ERR_INVALID_PASSWORD, Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import type { FileEntry } from '@zip.js/zip.js';
import { PasswordRequiredError, WrongPasswordError } from './errors';

configure({ useWebWorkers: false });

const SPREADSHEET = /\.(xlsx|xls|csv)$/i;
/** 압축을 푼 크기 상한 — 작은 zip 이 메모리를 다 쓰는 일을 막는다. */
const MAX_UNZIPPED = 50 * 1024 * 1024;

/**
 * 엑셀 파일 하나를 담은 zip 이면 그 파일을 꺼낸다. 아니면 null.
 * xlsx 자체도 zip 이라 안에 [Content_Types].xml 이 있으면 건드리지 않는다.
 */
export async function extractSpreadsheet(buf: Buffer, password?: string): Promise<Buffer | null> {
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) return null;
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(buf)));
  try {
    const entries = await reader.getEntries();
    if (entries.some((e) => e.filename === '[Content_Types].xml')) return null;
    const files = entries.filter((e): e is FileEntry => !e.directory && SPREADSHEET.test(e.filename));
    if (files.length !== 1) return null;
    const [file] = files;
    if (file.uncompressedSize > MAX_UNZIPPED) throw new Error('압축을 푼 파일이 너무 큽니다.');
    if (file.encrypted && !password) throw new PasswordRequiredError();
    try {
      // ZipCrypto 의 비밀번호 확인은 1바이트뿐이라 틀린 값이 통과할 수 있다 — CRC 까지 본다.
      return Buffer.from(await file.getData(new Uint8ArrayWriter(), { password, checkSignature: true }));
    } catch (e) {
      if (e instanceof Error && e.message === ERR_ENCRYPTED) throw new PasswordRequiredError();
      if (file.encrypted || (e instanceof Error && e.message === ERR_INVALID_PASSWORD)) throw new WrongPasswordError();
      throw e;
    }
  } finally {
    await reader.close();
  }
}
