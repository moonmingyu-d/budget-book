import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // 엑셀 비밀번호 해제 라이브러리가 쓰는 Node.js 'crypto'를 브라우저용으로 바꿔 끼운다
      crypto: fileURLToPath(new URL('./src/lib/nodeCryptoShim.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // 테스트에서도 같은 대체품을 쓰도록 (브라우저와 같은 코드 경로를 검증)
    server: { deps: { inline: ['officecrypto-tool'] } },
  },
})
