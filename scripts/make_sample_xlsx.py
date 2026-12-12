"""테스트용 '가짜' 뱅크샐러드 엑셀을 만든다. (실제 금융 데이터 아님)

python3 scripts/make_sample_xlsx.py
  -> test/fixtures/sample-banksalad.xlsx           (비밀번호 없음)
  -> test/fixtures/sample-banksalad-locked.xlsx    (비밀번호 1234)
필요: pip install openpyxl msoffcrypto-tool
"""
import datetime as dt
import io
import pathlib

import msoffcrypto
from openpyxl import Workbook

OUT = pathlib.Path(__file__).resolve().parent.parent / "test" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

ROWS = [
    # 날짜, 시간, 타입, 대분류, 소분류, 내용, 금액, 결제수단, 메모
    ("2026-12-12", "17:43", "지출", "생활", "미분류", "온라인쇼핑몰", -8200, "테스트페이 간편결제", ""),
    ("2026-12-12", "15:55", "지출", "생활", "미분류", "테스트마켓", -15620, "테스트카드B", ""),
    ("2026-12-10", "11:55", "지출", "카페/간식", "미분류", "테스트카페", -17480, "테스트카드A(긴 이름 (신)테스트 카드)", ""),
    ("2026-12-08", "09:46", "지출", "경조사", "미분류", "송금", -50000, "테스트페이 머니", "부조금"),
    ("2026-12-08", "06:02", "지출", "교통", "미분류", "버스.지하철", -1500, "테스트카드A(긴 이름 (신)테스트 카드)", ""),
    ("2026-12-08", "06:02", "지출", "교통", "미분류", "버스.지하철", -1500, "테스트카드A(긴 이름 (신)테스트 카드)", ""),
    ("2026-12-07", "19:12", "지출", "주거/통신", "미분류", "도시가스", -7290, "테스트은행 통장", ""),
    ("2026-12-05", "10:00", "이체", "이체", "미분류", "카드대금", -500000, "테스트은행 통장", ""),
    ("2026-12-05", "09:00", "수입", "급여", "미분류", "테스트회사", 3000000, "테스트은행 통장", ""),
    ("2026-12-04", "20:00", "지출", "식사", "미분류", "환불된 식당", 12000, "테스트카드B", "취소"),
    ("2026-11-30", "12:30", "지출", "식사", "미분류", "테스트식당", -9000, "테스트카드B", ""),
]


def build() -> bytes:
    wb = Workbook()
    status = wb.active
    status.title = "뱅샐현황"
    status.append([None, "1.고객정보"])
    status.append([None, "이름", "성별"])
    status.append([None, "홍길동", "남"])
    status.append([None, "3.재무현황"])
    status.append([None, "자산", "읽으면 안 되는 값", 999999999])

    sheet = wb.create_sheet("가계부 내역")
    sheet.append(["날짜", "시간", "타입", "대분류", "소분류", "내용", "금액", "화폐", "결제수단", "메모"])
    for d, t, typ, cat, sub, content, amount, pay, memo in ROWS:
        h, m = map(int, t.split(":"))
        sheet.append([dt.date.fromisoformat(d), dt.time(h, m), typ, cat, sub, content, amount, "KRW", pay, memo or None])
    for row in sheet.iter_rows(min_row=2):
        row[0].number_format = "yyyy-mm-dd"
        row[1].number_format = "hh:mm"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


plain = build()
(OUT / "sample-banksalad.xlsx").write_bytes(plain)

enc = io.BytesIO()
f = msoffcrypto.OfficeFile(io.BytesIO(plain))
f.encrypt("1234", enc)
(OUT / "sample-banksalad-locked.xlsx").write_bytes(enc.getvalue())
print("ok:", OUT)
