import { BadRequestException, Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ImportService, ImportSummary } from './import.service';

/**
 * POST /api/imports (multipart): file, accountId(결제수단이 섞인 파일이면 생략), password(선택).
 * 파일은 메모리에서만 다루고 디스크·DB 에 남기지 않는다. 비밀번호는 URL 이 아니라 본문으로만 받는다.
 */
@Controller('imports')
export class ImportController {
  constructor(private readonly importService: ImportService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }))
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { accountId?: string; password?: string },
  ): Promise<ImportSummary> {
    const accountId = body.accountId ? Number(body.accountId) : undefined;
    if (!file) throw new BadRequestException('file 이 없습니다.');
    if (accountId !== undefined && !Number.isInteger(accountId)) throw new BadRequestException('accountId 가 숫자가 아닙니다.');
    // multer 는 파일 이름을 latin1 로 넘긴다 — 한글 이름을 되살린다.
    const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    return this.importService.importFile({ accountId, fileName, buffer: file.buffer, password: body.password || undefined });
  }
}
