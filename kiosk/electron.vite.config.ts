import { resolve }     from 'path'
import { readFileSync } from 'fs'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// ── Load .env manually ────────────────────────────────────────────────────────
// electron-vite evaluates the config BEFORE Vite's env loading runs, so
// process.env.SUPABASE_URL is empty unless we read .env ourselves here.
function readEnvFile(): Record<string, string> {
  try {
    const lines = readFileSync(resolve(__dirname, '.env'), 'utf-8').split('\n')
    const out: Record<string, string> = {}
    for (const line of lines) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '').trim()
    }
    return out
  } catch {
    return {}
  }
}

const envFile = readEnvFile()

const supabaseUrl  = envFile.SUPABASE_URL      || process.env.SUPABASE_URL      || ''
const supabaseKey  = envFile.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''

if (!supabaseUrl || !supabaseKey) {
  console.warn('[electron-vite] WARNING: SUPABASE_URL or SUPABASE_ANON_KEY is empty. Check kiosk/.env')
} else {
  console.log(`[electron-vite] Supabase URL loaded: ${supabaseUrl.substring(0, 40)}…`)
}

const supabaseEnv = {
  __SUPABASE_URL__:      JSON.stringify(supabaseUrl),
  __SUPABASE_ANON_KEY__: JSON.stringify(supabaseKey),
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    define: supabaseEnv,
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
        },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react()],
  },
})
