"""합성 명세서 fixture 를 만든다. 값은 모두 가짜다([TEST]).
실행: uv run --with openpyxl --with msoffcrypto-tool python3 -I make_fixtures.py
"""
import io
import openpyxl
import msoffcrypto

TITLE = ["[TEST] 카드 이용내역 (합성)"]
HEADER = ["이용일자", "이용가맹점", "이용금액", "승인번호"]
ROWS = [
    ["2026.11.03 08:10", "스타벅스 광화문", "4,500", "A001"],
    ["2026.11.03 08:10", "스타벅스 광화문", "4,500", "A001"],  # 같은 시각 두 잔 — 진짜 두 건
    ["2026.11.05 18:30", "서울교통공사", "1,450", "A002"],
    ["2026.11.07 12:00", "쿠팡", "30,000", "A003"],
    ["2026.11.08 09:00", "쿠팡", "-30,000", "A003"],  # 취소
]
TOTAL = ["합계", "", "10,450", ""]


def xlsx_bytes(rows):
    wb = openpyxl.Workbook()
    ws = wb.active
    for r in rows:
        ws.append(r)
    b = io.BytesIO()
    wb.save(b)
    return b.getvalue()


all_rows = [TITLE, [], HEADER, *ROWS, TOTAL]
plain = xlsx_bytes(all_rows)
open("sample-card.xlsx", "wb").write(plain)

with open("sample-card-encrypted.xlsx", "wb") as o:  # 비밀번호 900101
    msoffcrypto.OfficeFile(io.BytesIO(plain)).encrypt("900101", o)

# 확장자만 .xls 인 HTML 표 (카드사·은행에서 흔하다). 같은 거래 + 다음 날 1건 더.
html_rows = [HEADER, *ROWS, ["2026.11.09 10:00", "GS25 역삼", "2,000", "A004"]]
cells = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in html_rows)
open("sample-card-html.xls", "w", encoding="utf-8").write(
    f'<html><head><meta charset="utf-8"></head><body><table>{cells}</table></body></html>'
)

# 은행 csv (EUC-KR). 등록된 은행 파서가 없어 '지원하지 않는 양식' 경로를 시험한다.
csv = "거래일시,적요,출금액,입금액,잔액\n2026-11-25 09:00,카드대금,10450,,500000\n"
open("sample-bank.csv", "wb").write(csv.encode("cp949"))
print("ok")
