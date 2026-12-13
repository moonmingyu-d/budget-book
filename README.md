# 우리집 가계부

뱅크샐러드에서 내보낸 엑셀을 한 달에 한 번 올리면, 부부가 각자 휴대폰에서 같은 가계부를 보고 내역마다 메모를 남길 수 있는 웹앱입니다.

- **화면**: 달력(첫 화면, 좌우로 밀어서 달 이동) · 요약(월별 추이 포함) · 카테고리 · 내역(검색/메모) · 자산(순자산·투자·대출·보험) · 업로드
- **실시간**: 한쪽에서 메모·카테고리 변경·삭제·업로드를 하면 다른 폰에도 바로 반영돼요. 폰이 다크 모드면 앱도 어둡게 바뀌어요.
- **비용**: 0원 (Firebase 무료 Spark 요금제, 결제수단 등록 없음)
- **개인정보**: 엑셀은 폰 브라우저 안에서만 열고, '가계부 내역' 시트의 거래와 '뱅샐현황' 시트의 재무·보험·투자·대출 현황·신용점수만 저장합니다. 이름·이메일 같은 고객정보, 현금흐름표, 비밀번호, 원본 파일은 저장하지 않습니다.
- **접근**: Firebase에 등록한 구글 계정 2개만 읽고 쓸 수 있습니다.

---

## 처음 한 번만: 설치 순서 (약 20분)

### 1. Firebase 프로젝트 만들기
1. <https://console.firebase.google.com> 접속 → **프로젝트 만들기**
2. 이름 예: `our-budget-book` (이 이름이 앱 주소가 됩니다: `our-budget-book.web.app`)
3. Google 애널리틱스는 **사용 안 함**으로 해도 됩니다.
4. 요금제는 기본값인 **Spark(무료)** 그대로 둡니다. 결제수단을 등록하지 않으면 요금이 나올 수 없습니다.

### 2. 웹 앱 등록 → 설정값 복사
1. 프로젝트 개요 화면에서 **웹(</>) 아이콘** → 앱 닉네임 입력 → 등록 (Hosting 체크는 안 해도 됨)
2. 화면에 나오는 `firebaseConfig` 값 중 `apiKey`, `projectId`, `appId` 를 복사합니다.
3. 이 폴더의 `.env.example` 을 복사해 `.env.local` 로 저장하고 값을 채웁니다.
   ```
   VITE_FIREBASE_API_KEY=복사한 apiKey
   VITE_FIREBASE_PROJECT_ID=복사한 projectId
   VITE_FIREBASE_APP_ID=복사한 appId
   ```
   > 이 값들은 비밀번호가 아니라 '어느 Firebase 프로젝트인지' 알려주는 주소 같은 것입니다. 데이터는 보안 규칙(`firestore.rules`)이 지킵니다. 그래도 `.env.local` 은 저장소에 올라가지 않게 막아 두었습니다.

### 3. 구글 로그인 켜기
> Firebase 콘솔은 메뉴 이름과 위치가 자주 바뀝니다. 왼쪽 메뉴에서 못 찾겠으면 **아래 주소로 바로 들어가세요.** (`<프로젝트ID>` 자리에 1번에서 만든 프로젝트 ID를 넣기. 콘솔 주소창의 `/project/` 뒤에 있는 값)

주소: `https://console.firebase.google.com/project/<프로젝트ID>/authentication`

**Authentication(인증)** 화면 → **시작하기** → **Sign-in method(로그인 방법)** 탭 → **Google** → 사용 설정 → 지원 이메일 선택 → 저장

### 4. 데이터베이스 만들기
주소: `https://console.firebase.google.com/project/<프로젝트ID>/firestore`

**Firestore Database** 화면 → **데이터베이스 만들기**
- 위치: `asia-northeast3 (서울)` 추천 (나중에 바꿀 수 없음)
- **프로덕션 모드**로 시작 (보안 규칙은 5번 배포 때 이 저장소의 규칙으로 덮어씁니다)

### 5. 두 사람 등록 (members)
Firestore Database 화면에서 **컬렉션 시작**
- 컬렉션 ID: `members`
- 문서 ID: **구글 계정 이메일** (예: `abc@gmail.com`)
- 필드: `name` (string) = 앱에 표시할 이름 (예: `남편`, `아내`)

같은 방법으로 아내분 이메일 문서도 하나 더 추가합니다. 여기 등록된 이메일만 앱을 쓸 수 있습니다.

### 6. 배포 (PC에서)
Node.js 22 이상이 설치된 PC에서 이 저장소 폴더를 열고 차례로 실행합니다.
```bash
npm install
```
```bash
npx firebase login
```
```bash
npx firebase use --add
```
(목록에서 1번에서 만든 프로젝트 선택, 별칭은 `default`)
```bash
npm run deploy
```
끝나면 `https://<프로젝트ID>.web.app` 주소가 나옵니다. 이 주소가 우리집 가계부입니다.

> `npm run deploy` 는 앱 화면과 보안 규칙(`firestore.rules`)을 함께 올립니다. 코드를 고친 뒤에도 같은 명령으로 다시 배포하면 됩니다.

### 6-1. 구글 로그인 주소 등록 (꼭 필요)
앱은 아이폰에서도 로그인이 풀리지 않도록 `프로젝트ID.web.app` 주소로 로그인합니다. 이 주소를 구글에 한 번 등록해야 합니다. 등록하지 않으면 로그인할 때 **`400 오류: redirect_uri_mismatch`** 가 나옵니다.

1. Firebase에 쓰는 구글 계정으로 아래 주소 열기
   `https://console.cloud.google.com/apis/credentials?project=<프로젝트ID>`
2. **OAuth 2.0 클라이언트 ID** 목록에서 **Web client (auto created by Google Service)** 클릭
3. **승인된 리디렉션 URI → URI 추가** 에 아래 주소 입력 → **저장**
   `https://<프로젝트ID>.web.app/__/auth/handler`
4. 반영까지 몇 분 걸릴 수 있어요. 잠시 후 폰에서 다시 로그인

### 7. 휴대폰 홈 화면에 추가
- **아이폰(사파리)**: 주소 열기 → 공유 버튼 → **홈 화면에 추가**
- **안드로이드(크롬)**: 주소 열기 → ⋮ 메뉴 → **홈 화면에 추가** (또는 '앱 설치')

---

## 매달 쓰는 법
1. 뱅크샐러드 → 설정 → **데이터 내보내기 → 파일로 받기** → 메일로 엑셀 받기 (앱 버전에 따라 가계부 탭의 톱니바퀴 안에 있을 수 있어요)
2. 가계부 앱 **업로드** 탭 → 엑셀 선택 → (비밀번호가 걸려 있으면) 비밀번호 입력
3. 미리보기에서 **새 내역 / 바뀐 내역 / 삭제 예정 / 그대로**와 **자산 현황**(순자산·투자·대출 등) 확인 → 저장

- 겹치는 기간을 다시 올려도 중복되지 않습니다. (날짜·시간·금액·결제수단이 같으면 같은 내역)
- 뱅크샐러드에서 카테고리·내용·메모를 고친 뒤 다시 올리면 앱에도 반영됩니다. **앱에서 쓴 메모는 그대로 남습니다.**
- 뱅크샐러드에서 지운 내역은 미리보기에 '삭제 예정'으로 먼저 보여주고, 저장하면 지웁니다.
- 내역을 누르면 **메모 · 카테고리 변경 · 삭제**를 할 수 있어요. (두 사람 모두 가능)
  - **카테고리 변경**: 쓰던 대분류에서 고르거나 직접 입력. 앱에서 바꾼 카테고리는 다음에 엑셀을 올려도 유지되고, '되돌리기'로 뱅크샐러드 분류로 돌아갈 수 있어요.
  - **메모**: 내가 쓴 메모는 고치거나 지울 수 있어요. 고친 메모에는 '(수정됨)'이 붙어요.
  - **삭제**: 완전히 지워져요(달린 메모 포함). 단, **같은 기간이 들어 있는 엑셀을 다시 올리면 다시 생겨요.** 영구히 없애려면 뱅크샐러드에서도 지우세요.
- **자산 탭**: '뱅샐현황' 시트 내용을 '한눈에(순자산·자산 구성) / 투자 / 대출·보험' 세 화면으로 보여줘요.
  - 올린 날 기준으로 기록되고(같은 날 다시 올리면 덮어씀), 달마다 쌓인 기록으로 **순자산 추이**를 그려요.
  - 처음 올릴 때는 미리보기 숫자가 엑셀의 '뱅샐현황'과 같은지 한 번 확인해 주세요. 다르면 미리보기에 주의 문구가 떠요.
- 카드대금 납부·내 계좌 간 이동 같은 **이체**는 수입·지출 합계에서 빠집니다. 취소·환불(+금액 지출)은 지출에서 차감됩니다.

---

## 개발자용

```bash
npm run dev        # 개발 서버 (.env.local 필요)
npm test           # 단위 테스트
npm run build      # 타입 검사 + 빌드
npm run emulators  # Firebase 에뮬레이터 (Java 필요) — .env.local 대신 VITE_USE_EMULATOR=1 VITE_FIREBASE_PROJECT_ID=demo-budget-book 로 실행
npm run sample     # 테스트용 가짜 엑셀 다시 만들기 (python3, openpyxl, msoffcrypto-tool 필요)
```

| 파일 | 하는 일 |
|---|---|
| `src/lib/banksalad.ts` | 엑셀 '가계부 내역' 시트 → 내역 목록, 중복 판별용 고유 번호 |
| `src/lib/xlsxFile.ts` | 비밀번호 해제 + '가계부 내역'·'뱅샐현황' 시트 읽기 |
| `src/lib/status.ts` | '뱅샐현황'(보고서 모양) → 자산·부채·보험·투자·대출·신용점수 (이름·이메일·현금흐름은 안 읽음) |
| `src/lib/nodeCryptoShim.ts` | 비밀번호 해제 라이브러리가 브라우저에서 돌도록 하는 암호 기능 대체품 |
| `src/lib/diff.ts` | 다시 올릴 때 새/바뀜/삭제/그대로 계산 |
| `src/lib/stats.ts` | 수입·지출 합계, 날짜별·카테고리별 집계 |
| `src/data.ts` | Firebase 읽기/쓰기 (내역, 메모, 자산 기록, 로그인) |
| `src/pages/*` | 화면 6개 |
| `firestore.rules` | 보안 규칙: 등록된 2명만, 메모는 본인 것만 수정·삭제, 정해진 항목만 저장 |

**데이터 구조 (Firestore)**
- `members/{이메일}` `{ name }` — 콘솔에서만 추가
- `transactions/{고유번호}` 뱅크샐러드 한 줄 (`date, time, month, type, category, subcategory, content, amount, currency, payment, bsMemo`) + 앱에서 바꾼 카테고리 `categoryOverride`(선택)
- `memos/{자동ID}` `{ txId, month, text, authorEmail, authorName, createdAt, editedAt? }` — 내역과 따로 저장해서 다시 올려도 유지
- `snapshots/{올린 날 YYYY-MM-DD}` '뱅샐현황'에서 읽은 자산 기록 `{ date, at, byName, creditScore, totalAssets, totalDebts, netWorth, assets[], debts[], insurance[], investments[], loans[] }` — 하루 하나, 순자산 추이용
- `meta/lastImport` 마지막 업로드 정보

⚠️ 실제 가계부 엑셀(`*.xlsx`)은 저장소에 올라가지 않도록 `.gitignore` 로 막아 두었습니다. `test/fixtures/sample-*.xlsx` 는 가짜 데이터입니다.
