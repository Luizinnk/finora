import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Testes dos cálculos (sem o plugin de PWA do app).
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
