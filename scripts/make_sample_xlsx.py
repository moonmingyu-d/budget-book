"""테스트용 '가짜' 뱅크샐러드 엑셀을 만든다. (실제 금융 데이터 아님. 이름·금액·회사명 모두 지어낸 값)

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


def build_status(ws) -> None:
    """'뱅샐현황' 시트를 실제 내보내기와 같은 '보고서 모양'으로 만든다.
    (B열부터 시작, 구역 제목 → 설명 → 머리글 → 내용 → 총계, 합친 칸 포함. 값은 전부 가짜)"""
    r = 1

    def put(row, col, value):
        ws.cell(row=row, column=col, value=value)

    def title(text, desc):
        nonlocal r
        put(r, 2, text)
        put(r + 1, 2, desc)
        r += 2

    # 1. 고객정보 — 앱은 신용점수만 읽는다 (이름·이메일 등은 읽지 않음)
    title("1.고객정보", "사용자의 기본 정보에 해당하는 항목입니다.")
    for c, v in zip(range(2, 7), ["이름", "성별", "연령(만 나이)", "신용점수(KCB)", "이메일"]):
        put(r, c, v)
    for c, v in zip(range(2, 7), ["홍길동", "남", 30, 850, "sample@example.com"]):
        put(r + 1, c, v)
    ws.merge_cells(start_row=r, start_column=6, end_row=r, end_column=7)
    ws.merge_cells(start_row=r + 1, start_column=6, end_row=r + 1, end_column=7)
    r += 3

    # 2. 현금흐름현황 — 앱은 읽지 않는다 (가계부 내역으로 직접 계산)
    title("2.현금흐름현황", "최근 1년 동안의 현금흐름을 분석합니다.")
    for c, v in zip(range(2, 7), ["항목", "총계", "월평균", "2026-11", "2026-12"]):
        put(r, c, v)
    for i, row in enumerate([["급여", 6000000, 3000000, 3000000, 3000000], ["월수입 총계", 6000000, 3000000, 3000000, 3000000], ["순수입 총계", 777777777, 1, 1, 1]]):
        for c, v in zip(range(2, 7), row):
            put(r + 1 + i, c, v)
    r += 5

    # 3. 재무현황 — 왼쪽 자산, 오른쪽 부채. '항목'은 여러 줄을 합친 칸, '상품명'은 두 칸을 합친 칸
    title("3.재무현황", "데이터를 내보낸 시점의 자산과 부채 상태를 분석합니다.")
    put(r, 2, "자산"); ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5)
    put(r, 6, "부채"); ws.merge_cells(start_row=r, start_column=6, end_row=r, end_column=9)
    r += 1
    for c, v in [(2, "항목"), (3, "상품명"), (5, "금액"), (6, "항목"), (7, "상품명"), (9, "금액")]:
        put(r, c, v)
    ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
    ws.merge_cells(start_row=r, start_column=7, end_row=r, end_column=8)
    r += 1
    assets = [
        ("자유입출금 자산", [("테스트은행 입출금통장", 1234567), ("테스트페이 머니 - test****", 311), ("e-테스트예금", 0)]),
        ("신탁 자산", [(None, None)]),
        ("현금 자산", [("현금", 0)]),
        ("저축성 자산", [("테스트 청약통장", 2000000)]),
        ("투자성 자산", [("미국 ETF B", 11300000), ("국내주식 A", 5200000), ("CMA계좌", 516)]),
        ("부동산", [("테스트 아파트", 520000000)]),
        ("동산", [("테스트 자동차", 32000000)]),
        ("기타 실물 자산", [(None, None)]),
        ("보험 자산", [("테스트 건강보험", 0)]),
        ("연금 자산", [("테스트 퇴직연금", 11500000)]),
    ]
    debts = [("장기대출", "테스트은행 주택담보대출", 336500000)]
    start = r
    total_assets = 0
    for group, items in assets:
        put(r, 2, group)
        if len(items) > 1:
            ws.merge_cells(start_row=r, start_column=2, end_row=r + len(items) - 1, end_column=2)
        for name, amount in items:
            put(r, 3, name); put(r, 5, amount)
            ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
            total_assets += amount or 0
            r += 1
    for i, (group, name, amount) in enumerate(debts):
        put(start + i, 6, group); put(start + i, 7, name); put(start + i, 9, amount)
    total_debts = sum(d[2] for d in debts)
    # 실제 파일의 총자산·총부채·순자산 칸은 수식이라 저장된 값이 0으로 읽힌다 → 똑같이 0을 넣어 둔다
    put(r, 2, "총자산"); ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4); put(r, 5, 0)
    put(r, 6, "총부채"); ws.merge_cells(start_row=r, start_column=6, end_row=r, end_column=8); put(r, 9, 0)
    put(r + 1, 2, "순자산"); ws.merge_cells(start_row=r + 1, start_column=2, end_row=r + 1, end_column=9)
    put(r + 2, 2, 0); ws.merge_cells(start_row=r + 2, start_column=2, end_row=r + 2, end_column=9)
    r += 4

    def table(head, rows, summary):
        nonlocal r
        for c, v in enumerate(head, start=2):
            put(r, c, v)
        r += 1
        for row in rows:
            for c, v in enumerate(row, start=2):
                put(r, c, v)
            r += 1
        put(r, 2, "총계"); ws.merge_cells(start_row=r, start_column=2, end_row=r + 1, end_column=2)
        for c, v in summary[0]:
            put(r, c, v)
        for c, v in summary[1]:
            put(r + 1, c, v)
        r += 3

    title("4.보험현황", "사용자가 보유한 보험상품 현황을 분석합니다.")
    table(["금융사", "보험명", "계약상태", "총납입금", "계약일자", "만기일자"], [
        ["테스트손해보험", "테스트 건강보험", "정상", 0, "2024-11-22", "2098-11-22"],
        ["테스트화재", "테스트 자동차보험", "정상", 1000000, dt.date(2026, 4, 7), "2027-04-07"],
    ], [[(3, "보유계약건수"), (4, "정상 2건"), (5, "총 납입금")], [(3, "총 2건"), (4, "만기/휴면 0건"), (5, 1000000)]])

    title("5.투자현황", "사용자가 보유한 투자상품 현황을 분석합니다.")
    table(["투자상품종류", "금융사", "상품명", "투자원금", "평가금액", "수익률", "가입일자", "만기일자"], [
        ["주식", "테스트증권", "미국 ETF B", 11540000, 11300000, -2.08, None, None],
        ["주식", "다른증권", "국내주식 A", 4810000, 5200000, "8.11", None, None],
    ], [[(4, "보유상품개수"), (5, "총 투자 원금"), (6, "총 평가 금액"), (7, "총 수익률")], [(4, "총 2개"), (5, 16350000), (6, 16500000), (7, "0.92 %")]])

    title("6.대출현황", "사용자가 보유한 대출상품 현황을 분석합니다.")
    table(["대출종류", "금융사", "상품명", "대출원금", "대출잔액", "대출금리", "대출신규일", "대출만기일"], [
        ["은행 대출", "테스트은행", "테스트은행 주택담보대출", 340000000, 336500000, 4.1, "2026-08-28", "2056-08-28"],
    ], [[(4, "보유 대출 상품"), (5, "총 대출 원금"), (6, "총 대출 잔액")], [(4, 1), (5, 340000000), (6, 336500000)]])


def build() -> bytes:
    wb = Workbook()
    build_status(wb.active)
    wb.active.title = "뱅샐현황"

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
