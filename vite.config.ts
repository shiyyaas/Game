import {defineConfig} from 'vite'

const headers = {
  'Content-Security-Policy': "default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; object-src 'none'",
  'Permissions-Policy': 'camera=(self), microphone=()',
}

export default defineConfig({
  server:{headers},
  preview:{headers},
})
