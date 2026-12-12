import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

const env = import.meta.env
const projectId: string | undefined = env.VITE_FIREBASE_PROJECT_ID
const useEmulator = env.VITE_USE_EMULATOR === '1'

/** .env.local 에 Firebase 설정이 들어 있는지 */
export const configured = Boolean(projectId && (env.VITE_FIREBASE_API_KEY || useEmulator))

/**
 * Firebase Hosting(…web.app)에서 열면 로그인 도메인을 같은 주소로 맞춘다.
 * 아이폰 사파리가 다른 도메인 저장소를 막아서 로그인이 풀리는 문제를 피하기 위함.
 */
function authDomain(): string {
  if (env.VITE_FIREBASE_AUTH_DOMAIN) return env.VITE_FIREBASE_AUTH_DOMAIN
  const host = location.hostname
  if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) return host
  return `${projectId}.firebaseapp.com`
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'emulator',
  authDomain: authDomain(),
  projectId: projectId || 'demo-budget-book',
  appId: env.VITE_FIREBASE_APP_ID,
})

export const auth = getAuth(app)
export const db = getFirestore(app)

if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

// 로컬 에뮬레이터 테스트 전용: 가짜 구글 계정으로 로그인 (실제 배포본에서는 동작하지 않음)
if (useEmulator) {
  void import('firebase/auth').then(({ GoogleAuthProvider, signInWithCredential }) => {
    ;(window as unknown as Record<string, unknown>).__testSignIn = (email: string) =>
      signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })))
  })
}
