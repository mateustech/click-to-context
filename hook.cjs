const fs = require('node:fs')
const path = require('node:path')

const MAX_AGE_MS = 30 * 60 * 1000 // captures older than this are dropped
const pendingFile = path.resolve(__dirname, '..', 'captures', 'pending.json')

let queue
try {
  queue = JSON.parse(fs.readFileSync(pendingFile, 'utf8'))
  fs.unlinkSync(pendingFile)
} catch {
  process.exit(0)
}
if (!Array.isArray(queue)) process.exit(0)

const now = Date.now()
const fresh = queue.filter((c) => now - Date.parse(c.capturedAt || 0) < MAX_AGE_MS)
if (!fresh.length) process.exit(0)

const lines = [
  '<element-captures>',
  'The user inspected ' +
    fresh.length +
    ' element(s) in the running app (dev-server inspector) just before this prompt — the request most likely refers to them. src/... paths are relative to the app root.',
  '',
]
fresh.forEach((c, i) => {
  const component = c.component || {}
  const trail = Array.isArray(component.trail) ? component.trail : []
  const title = (trail[0] && trail[0].name) || c.selector || 'element'
  lines.push('[' + (i + 1) + '] ' + title)
  if (component.source) lines.push('    Source: ' + component.source)
  const chain = trail
    .map((t) => (t.source ? t.name + ' (' + t.source + ')' : t.name))
    .join(' < ')
  if (chain) lines.push('    Components: ' + chain)
  if (c.url) lines.push('    Route: ' + c.url)
  if (c.selector) lines.push('    Selector: ' + c.selector)
  if (c.text) lines.push('    Text: ' + JSON.stringify(c.text))
  if (c.html) {
    lines.push('    HTML:')
    lines.push(
      c.html
        .split('\n')
        .map((l) => '      ' + l)
        .join('\n'),
    )
  }
  lines.push('')
})
lines.push('</element-captures>')
console.log(lines.join('\n'))
