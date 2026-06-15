import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

// "Add element to chat" for Claude Code, dev-server only. The plugin injects
// client.js into index.html and exposes POST /__claude-capture, which appends
// each capture to .claude/captures/pending.json at the repo root. Claude Code's
// UserPromptSubmit hook (hook.cjs) drains that queue into the next prompt.
//
// PORTING to another dev server (Next, webpack, SvelteKit…): serve client.js at
// a stable URL and route the POST through `appendCapture`. The two helpers below
// are the whole server-side contract — everything else here is Vite wiring.

const HERE = path.dirname(fileURLToPath(import.meta.url))

function capturesDirOf(root: string) {
  return path.join(findRepoRoot(root), '.claude', 'captures')
}

function appendCapture(root: string, capture: unknown): number {
  const dir = capturesDirOf(root)
  const pendingFile = path.join(dir, 'pending.json')
  fs.mkdirSync(dir, { recursive: true })
  const queue: unknown[] = fs.existsSync(pendingFile)
    ? JSON.parse(fs.readFileSync(pendingFile, 'utf8'))
    : []
  queue.push(capture)
  fs.writeFileSync(pendingFile, JSON.stringify(queue, null, 2))
  return queue.length
}

export default function clickToClaude(): Plugin {
  return {
    name: 'click-to-claude',
    apply: 'serve',
    transformIndexHtml() {
      return [
        {
          tag: 'script',
          attrs: { type: 'module', src: '/__claude-inspector.js' },
          injectTo: 'body',
        },
      ]
    },
    configureServer(server) {
      const clientPath = path.join(HERE, 'client.js')

      server.middlewares.use('/__claude-inspector.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript')
        res.end(fs.readFileSync(clientPath, 'utf8'))
      })

      server.middlewares.use('/__claude-capture', (req, res, next) => {
        if (req.method !== 'POST') return next()
        let body = ''
        req.on('data', (chunk) => {
          body += chunk
        })
        req.on('end', () => {
          try {
            const queued = appendCapture(server.config.root, JSON.parse(body))
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ queued }))
          } catch (err) {
            res.statusCode = 400
            res.end(String(err))
          }
        })
      })
    },
  }
}

function findRepoRoot(from: string): string {
  let dir = from
  while (!fs.existsSync(path.join(dir, '.git'))) {
    const parent = path.dirname(dir)
    if (parent === dir) return from
    dir = parent
  }
  return dir
}
