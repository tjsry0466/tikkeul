# 티끌 (tikkeul)

여러 카드·통장의 엑셀 명세서를 올리면 한 형식으로 합쳐 월별로 보여 주는 나만의 가계부 PWA.

```
엑셀 파일 ─▶ ① Loader ─▶ ② 양식 판정 ─▶ ③ Parser(전략) ─▶ ④ 중복·분류·저장 ─▶ ⑤ 합계 대조
             (암호 xlsx ·    (canParse)     기관·양식마다      (Postgres)          (명세서 합계와
              HTML .xls ·                   클래스 1개                              같아야 성공)
              EUC-KR csv)
```

- `apps/api` — NestJS + Drizzle + Postgres. 빌드한 PWA 도 같은 서버가 내보낸다(컨테이너 1개).
- `apps/web` — Vite + React + vite-plugin-pwa. 탭: 요약 · 내역 · 올리기.

## 로컬 실행

```bash
pnpm install
pnpm dev:db                       # Postgres :54329 (podman/docker compose)
cp apps/api/.env.example apps/api/.env
pnpm dev:api                      # :3000, 기동 때 마이그레이션 + 기본 분류
pnpm dev:web                      # :5173, /api 는 :3000 으로 프록시
```

## 새 카드사·은행 양식 추가

1. 앱 «올리기»에 그 파일을 넣는다. 파서가 없으면 표 앞부분 미리보기가 나온다.
2. `apps/api/src/import/parsers/<기관>-<양식>.parser.ts` 에 `StatementParser` 를 구현한다(예시: `apps/api/test/sample-card.parser.ts`).
   - 금액은 나간 돈 음수 · 들어온 돈/취소 양수, 시각은 KST.
   - 파일에 합계가 있으면 `statementTotal` 로 돌려준다.
3. `parsers/index.ts` 의 `ALL_PARSERS` 에 한 줄 추가.
4. 실제 파일의 **구조만** 본뜬 합성 fixture 를 `test/fixtures/make_fixtures.py` 에 추가하고 테스트를 쓴다. 실제 명세서는 커밋하지 않는다.
5. 성공 기준: 실제 파일을 올렸을 때 «명세서 합계와 맞습니다 ✓».

## 데이터 원칙

- 원본 파일·비밀번호는 서버 메모리에서만 쓰고 저장하지 않는다(파일은 sha256 만).
- 원본 행 전체를 DB 에 넣지 않는다(카드·계좌번호가 섞일 수 있다).
- 서비스 워커는 앱 껍데기만 캐시하고 `/api` 응답은 캐시하지 않는다.
