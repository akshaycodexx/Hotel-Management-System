import { defineConfig, type Plugin } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import babel from '@rolldown/plugin-babel'

/**
 * Guards Vite's dev transform pipeline (`vite:oxc`) against malformed or scanner-injected
 * query strings on source module requests (e.g. `/src/main.tsx?'%30start-sleep+-s+15.0`)
 * without ever blocking legitimate Vite / plugin query parameters.
 */
function sanitizeDevModuleQueryPlugin(): Plugin {
  return {
    name: 'sanitize-dev-module-query',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.includes('?')) {
          return next()
        }

        const qIdx = req.url.indexOf('?')
        const pathname = req.url.slice(0, qIdx)
        const rawQuery = req.url.slice(qIdx + 1)

        if (!/\.(tsx?|jsx?|mjs|cjs|css)$/i.test(pathname)) {
          return next()
        }

        let decoded: string
        try {
          decoded = decodeURIComponent(rawQuery)
        } catch {
          res.statusCode = 400
          res.end('Bad Request')
          return
        }

        // Only block obviously malicious / scanner injection characters
        if (/['"<>;|`\\\s]/.test(decoded)) {
          res.statusCode = 400
          res.end('Bad Request')
          return
        }

        return next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  resolve: {
    dedupe: ['react', 'react-dom', 'react/compiler-runtime'],
  },
  optimizeDeps: {
    // Pre-bundle core deps upfront so lazy-loaded routes never trigger mid-session
    // Vite dep re-optimization / duplicate React instance crashes.
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-router-dom',
      'react-redux',
      '@reduxjs/toolkit',
      'axios',
      'clsx',
      'lucide-react',
      'react-hot-toast',
      'recharts',
      'qrcode',
      'qrcode.react',
      'date-fns',
      'date-fns-tz',
      'framer-motion',
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  plugins: [
    sanitizeDevModuleQueryPlugin(),
    react(),
    // Run React Compiler in production builds; keep dev HMR fast & immune to useMemoCache mismatch
    ...(command === 'build' ? [babel({ presets: [reactCompilerPreset()] })] : []),
    tailwindcss(),
  ],
}))
