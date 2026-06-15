# click-to-claude

Copilot's "Add element to chat", but for Claude Code. Click an element in your
running app and its context — component name, file:line, selector, HTML — lands
attached to your next prompt. No paste, no screenshot, no describing it by hand.

```
browser (dev)                 Vite dev server              Claude Code
─────────────                 ───────────────              ───────────
Alt+Shift+C / button          POST /__claude-capture       UserPromptSubmit hook
  → click an element     →      → .claude/captures/   →      → injects <element-captures>
                                  pending.json (queue)         into the prompt context
```

Three files, no dependencies beyond Vite itself. Works in any browser, including
VSCode's built-in one — the inspector is code injected into the dev bundle, not a
browser extension.

## Requirements

- A **Vite** dev server (tested on 6). The DOM/selector/HTML capture is
  framework-agnostic; the element → file:line mapping uses React 18's fiber
  `_debugSource` (React 19 removed it, so there capture degrades to DOM-only).
  Other frameworks need a small adapter — see [Porting](#porting).
- **Claude Code** (CLI or VSCode extension) in the repo, with hooks enabled.

## Install

1. **Copy this folder** into the repo, e.g. `dev/click-to-claude/`, and add the
   plugin to `vite.config.ts`:

   ```ts
   import clickToClaude from './dev/click-to-claude/vite-plugin'

   export default defineConfig({
     plugins: [react(), clickToClaude()],
   })
   ```

2. **Copy `hook.cjs`** to `.claude/hooks/hook.cjs` (the script resolves the queue
   relative to that path).

3. **Register the hook** in `.claude/settings.json` (merge `settings.snippet.json`
   from this folder; copy it if the file doesn't exist yet). Then run `/hooks` in
   Claude Code or restart the session to reload.

4. **Gitignore the queue**: add `.claude/captures/` to `.gitignore`.

## Usage

| Action | How |
|---|---|
| Toggle inspect mode | `Alt+Shift+C` or the floating button (bottom-right) |
| Capture | hover (highlights + shows component and file:line) → click |
| Capture several | keep clicking — they queue and arrive in the same prompt |
| Exit | `Esc` or the button |
| Use | go back to Claude Code and just type the request — captures come attached |

Queue semantics: **single-use** (each capture attaches to exactly one prompt,
then is discarded) and **30-minute TTL** (a forgotten capture won't pollute
tomorrow's prompt). To drop captures without using them, delete
`.claude/captures/pending.json`.

## Porting

Three seams, in order of how likely you are to touch them:

1. **Framework adapter** (`client.js`) — maps a DOM node to its component and
   source. The React adapter reads the fiber's `_debugSource`. For Vue, Svelte,
   Angular, etc., write an adapter returning `{ name, source, trail }` (or `null`)
   and add it to the `adapters` array. The marker comment above `reactAdapter`
   describes the shape. Without any adapter the capture still works, just
   DOM-only (selector + HTML + text).

2. **Dev-server integration** (`vite-plugin.ts`) — to use a server other than
   Vite (Next, webpack, SvelteKit…), serve `client.js` at a stable URL and route
   `POST /__claude-capture` through the exported `appendCapture` helper. Those two
   things are the whole server-side contract.

3. **Agent hook** (`hook.cjs`) — to target an agent other than Claude Code, keep
   the queue-draining logic and emit the context in whatever format that agent's
   pre-prompt hook expects.

## Notes

- **Dev server only** (`apply: 'serve'`) — none of this ships in a production build.
- **Clicks in inspect mode are inert**: the inspector swallows `pointerdown` in
  the capture phase, so capturing won't close a drawer/dialog (Radix
  dismiss-on-outside), steal focus, or navigate. `Esc` to exit also won't close an
  open dialog.
- **HTML is truncated at 4 KB** — capture the specific block, not the giant
  container (the hover label shows the component name as your granularity guide).
- The hover label and toast assume a dark theme (hardcoded purple). Tweak the
  colors in `client.js` if they clash with your app.

## The files

| File | Role |
|---|---|
| `vite-plugin.ts` | injects the client into `index.html`, exposes `POST /__claude-capture` → writes the queue |
| `client.js` | inspect UI (overlay, label, button) + capture via the framework adapter + POST |
| `hook.cjs` | `UserPromptSubmit` hook: drains the queue and prints it → becomes prompt context |
