# tikkeul — 개인 가계부 PWA

개인(life) 맥락이다. 회사(getmiso) 자격증명은 쓰지 않는다. 진척·결정은 life vault `projects/ledger/ledger.md` 허브에 남긴다(`/life-save`).

## 규칙

- 실제 명세서 파일·거래 내역·비밀번호를 레포·로그·테스트에 넣지 않는다. 테스트는 `[TEST]` 합성 fixture 만 쓴다.
- 새 양식 파서는 실제 파일 한 장을 보고 만든다(머리글 추측 금지). 성공 = 파싱 합계가 명세서 합계와 같다.
- 금액은 원 단위 정수, 나간 돈 음수. 시각은 KST 로 해석해 timestamptz 로 저장.
- 첫 은행 파서의 성공 기준에 «카드대금 출금 줄이 미분류 지출로 남지 않는다»를 넣는다. 남으면 카드 지출이 두 번 잡힌다. 적요 문구는 실제 파일을 보고 `카드대금` 분류 규칙으로 만든다.
- 카드 파일이 취소를 «새 줄» 대신 «원래 줄의 상태 변경»으로 표시하면, 다시 올릴 때 중복 키에 막혀 취소가 빠진다. 실제 파일에서 먼저 확인한다.

## 검증

```bash
pnpm dev:db                                        # podman compose, Postgres :54329
psql postgres://tikkeul:tikkeul@localhost:54329/tikkeul -c 'create database tikkeul_test'   # 처음 한 번
pnpm --filter @tikkeul/api test                    # vitest: 단위 + HTTP e2e(실제 Postgres, tikkeul_test 를 매번 초기화)
pnpm build && (cd apps/api && PORT=3123 node dist/main)   # PWA + API 한 서버, http://localhost:3123
```

- 이미지: `podman build -t tikkeul:dev .` 뒤 `podman run -p 3130:3000 -e DATABASE_URL=postgres://tikkeul:tikkeul@host.containers.internal:54329/<db> localhost/tikkeul:dev` 로 띄워 `/`·`/sw.js` 200 과 csv·암호 fixture 업로드를 본다. 빌드·테스트만으로는 런타임 의존성 누락(예: devDependency 로 들어간 `dotenv`)을 못 잡는다.
- 남길 증거: 테스트 요약 줄, 실서버에서 `/manifest.webmanifest`·`/sw.js` 200, 업로드 응답의 `totalMatches`.
- 실패 시: `.env` 는 `apps/api/.env`(dotenv 는 cwd 기준). podman VM 디스크가 차면 이미지 빌드가 `no space left on device` 로 실패한다.

## 배포 (미정)

홈랩 k8s(catlog 와 같은 ArgoCD 패턴) 예정. 금융 데이터라 공개 게이트웨이(`home-gateway`, `*.kyojs.com`)에 올리지 않는다 — tailnet/LAN 전용 경로와 인증을 함께 정한다(API 에 인증이 아직 없다 — LAN 전용이면 집 와이파이의 모든 기기가 읽고 쓸 수 있다).
