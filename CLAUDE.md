# 우리집 가계부 — 작업 메모

- 뱅크샐러드 엑셀('가계부 내역' 시트만) → Firebase(Firestore) → 부부 2명이 보는 React 웹앱(Vite, TypeScript). 설명은 README.md.
- 사용자는 비전공자. 설명은 한국어로 쉽게.
- **실제 금융 데이터(엑셀, 캡처, 이메일)를 절대 커밋하지 말 것.** 저장소는 공개 상태일 수 있음. 테스트는 `test/fixtures/sample-*.xlsx`(가짜)만.
- '뱅샐현황' 시트(고객정보·재무·보험·투자·대출)는 읽지 않기로 사용자와 합의함.
- 내역 고유 번호 = 날짜|시간|금액|결제수단 (+같은 값 순번). 앱 메모는 `memos` 컬렉션에 따로 저장 → 재업로드에도 유지.
- 이체는 합계에서 제외, 환불(+금액 지출)은 지출에서 차감.
- 앱 카테고리 변경 = `categoryOverride` 필드 (뱅크샐러드 `category`보다 우선, 재업로드 시 merge로 보존). 화면·집계는 반드시 `categoryOf()`/`subcategoryOf()` 사용.
- 앱 삭제 = 완전 삭제(메모 포함). 같은 기간 재업로드 시 다시 생기는 것은 사용자가 동의한 동작.
- 변경 후 확인: `npm test`, `npm run build`. 보안 규칙을 바꾸면 에뮬레이터로 확인.
- `officecrypto-tool` 은 Node 'crypto'를 써서 `vite.config.ts` 에서 `src/lib/nodeCryptoShim.ts` 로 바꿔 끼움. 지우지 말 것.
