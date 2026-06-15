;(() => {
  if (window.__claudeInspector) return
  window.__claudeInspector = true

  let active = false
  let target = null

  const overlay = document.createElement('div')
  overlay.style.cssText =
    'position:fixed;pointer-events:none;z-index:2147483646;' +
    'background:rgba(124,93,250,.18);outline:2px solid #7c5dfa;border-radius:3px;display:none'

  const label = document.createElement('div')
  label.style.cssText =
    'position:fixed;pointer-events:none;z-index:2147483647;display:none;' +
    'background:#1c1530;color:#cfc4ff;border:1px solid #7c5dfa;border-radius:6px;' +
    'padding:3px 8px;font:12px/1.5 monospace;max-width:60vw;white-space:nowrap;' +
    'overflow:hidden;text-overflow:ellipsis'

  const toast = document.createElement('div')
  toast.style.cssText =
    'position:fixed;right:16px;bottom:64px;z-index:2147483647;display:none;' +
    'background:#1c1530;color:#e6e0ff;border:1px solid #7c5dfa;border-radius:8px;' +
    'padding:8px 14px;font:13px/1.4 sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.4)'

  const fab = document.createElement('button')
  fab.type = 'button'
  fab.title = 'Inspect element for Claude (Alt+Shift+C)'
  fab.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/>' +
    '<line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/>' +
    '<line x1="12" x2="12" y1="22" y2="18"/></svg>'
  fab.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:36px;height:36px;' +
    'display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;' +
    'border:1px solid rgba(124,93,250,.5);background:#1c1530;color:#9b86e8;opacity:.7;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.35);transition:opacity .15s,background .15s,color .15s'

  function renderFab() {
    fab.style.background = active ? '#7c5dfa' : '#1c1530'
    fab.style.color = active ? '#fff' : '#9b86e8'
    fab.style.opacity = active ? '1' : '.7'
    fab.style.boxShadow = active
      ? '0 0 0 4px rgba(124,93,250,.25), 0 2px 10px rgba(0,0,0,.35)'
      : '0 2px 10px rgba(0,0,0,.35)'
  }

  fab.addEventListener('mouseenter', () => {
    fab.style.opacity = '1'
  })
  fab.addEventListener('mouseleave', renderFab)
  ;['pointerdown', 'mousedown', 'touchstart'].forEach((type) =>
    fab.addEventListener(type, (e) => {
      e.preventDefault()
      e.stopPropagation()
    }),
  )
  fab.addEventListener('click', (e) => {
    e.stopPropagation()
    setActive(!active)
  })

  document.documentElement.append(overlay, label, toast, fab)
  const ownNodes = [overlay, label, toast, fab]

  let toastTimer
  function showToast(msg, ms) {
    toast.textContent = msg
    toast.style.display = 'block'
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.style.display = 'none'
    }, ms || 2500)
  }

  function setActive(on) {
    active = on
    renderFab()
    document.documentElement.style.cursor = on ? 'crosshair' : ''
    if (!on) {
      overlay.style.display = label.style.display = 'none'
      target = null
    }
    showToast(on ? 'Inspector on — click an element to capture it, Esc to exit' : 'Inspector off')
  }

  // Framework adapters resolve a DOM node to its component context:
  //   { name, source, trail } or null when the node can't be resolved.
  //   source  "file:line" of the node itself, when the framework exposes it
  //   trail   nearest components going outward — [{ name, source }, ...]
  //
  // PORTING: write an adapter for your stack and add it to `adapters`. Vue
  // hangs __vueParentComponent off the node; Svelte/Angular need their own
  // probes. Without an adapter the capture still works, just DOM-only.

  const reactAdapter = (() => {
    function fiberOf(el) {
      for (const key in el) if (key.startsWith('__reactFiber$')) return el[key]
      return null
    }
    function sourceOf(fiber) {
      const src = fiber && fiber._debugSource // dropped in React 19 — source degrades to null
      if (!src || !src.fileName) return null
      const file = String(src.fileName).replace(/^.*?\/(src\/)/, '$1')
      return src.lineNumber ? file + ':' + src.lineNumber : file
    }
    function nameOf(type) {
      if (typeof type === 'function') return type.displayName || type.name || null
      if (type && typeof type === 'object') {
        if (type.render) return nameOf(type.render) // forwardRef
        if (type.type) return nameOf(type.type) // memo
      }
      return null
    }
    return (el) => {
      let fiber = fiberOf(el)
      if (!fiber) return null
      const source = sourceOf(fiber)
      const trail = []
      while (fiber && trail.length < 3) {
        const name = nameOf(fiber.type)
        if (name) trail.push({ name, source: sourceOf(fiber) })
        fiber = fiber.return
      }
      return { name: (trail[0] && trail[0].name) || null, source, trail }
    }
  })()

  const adapters = [reactAdapter]

  function describe(el) {
    for (const adapter of adapters) {
      const info = adapter(el)
      if (info) return info
    }
    return null
  }

  function cssPath(el) {
    const parts = []
    let node = el
    while (node && node.nodeType === 1 && parts.length < 5) {
      if (node.id) {
        parts.unshift('#' + node.id)
        break
      }
      const testId = node.getAttribute('data-testid')
      if (testId) {
        parts.unshift('[data-testid="' + testId + '"]')
        break
      }
      let part = node.tagName.toLowerCase()
      const cls = Array.from(node.classList).slice(0, 2)
      if (cls.length) part += '.' + cls.join('.')
      const parent = node.parentElement
      if (parent) {
        const siblings = Array.from(parent.children).filter((s) => s.tagName === node.tagName)
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')'
      }
      parts.unshift(part)
      node = parent
    }
    return parts.join(' > ')
  }

  function trimmedHtml(el) {
    const html = el.outerHTML
    if (html.length <= 4000) return html
    return html.slice(0, 4000) + '\n<!-- …truncated (' + html.length + ' chars total) -->'
  }

  function capture(el) {
    const rect = el.getBoundingClientRect()
    const info = describe(el)
    const payload = {
      capturedAt: new Date().toISOString(),
      url: location.hash || location.pathname,
      selector: cssPath(el),
      component: info,
      text: (el.innerText || '').trim().slice(0, 200),
      html: trimmedHtml(el),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
    }
    fetch('/__claude-capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then((data) => {
        const name = (info && info.name) || payload.selector
        showToast('✓ ' + name + ' captured — ' + data.queued + ' queued for Claude', 3000)
      })
      .catch(() => showToast('✗ capture failed (dev server down?)', 4000))
  }

  // Listeners run in the capture phase so the app underneath neither swallows
  // nor reacts to clicks while inspecting.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault()
        setActive(!active)
      } else if (active && e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation() // don't let Radix et al. close a dialog on the same Esc
        setActive(false)
      }
    },
    true,
  )

  window.addEventListener(
    'mousemove',
    (e) => {
      if (!active) return
      const el = e.target
      if (!(el instanceof Element) || ownNodes.some((n) => n.contains(el))) return
      target = el
      const rect = el.getBoundingClientRect()
      overlay.style.display = 'block'
      overlay.style.left = rect.x + 'px'
      overlay.style.top = rect.y + 'px'
      overlay.style.width = rect.width + 'px'
      overlay.style.height = rect.height + 'px'
      const info = describe(el)
      const name = (info && info.name) || el.tagName.toLowerCase()
      label.textContent = name + (info && info.source ? ' — ' + info.source : '')
      label.style.display = 'block'
      label.style.left = Math.min(rect.x, innerWidth - 320) + 'px'
      label.style.top = Math.max(rect.y - 28, 4) + 'px'
    },
    true,
  )

  ;['pointerdown', 'mousedown', 'touchstart'].forEach((type) =>
    window.addEventListener(
      type,
      (e) => {
        if (!active) return
        if (e.target instanceof Element && ownNodes.some((n) => n.contains(e.target))) return
        e.preventDefault()
        e.stopImmediatePropagation()
      },
      true,
    ),
  )

  window.addEventListener(
    'click',
    (e) => {
      if (!active) return
      if (e.target instanceof Element && ownNodes.some((n) => n.contains(e.target))) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const el = target || e.target
      if (el instanceof Element) capture(el)
    },
    true,
  )

  console.info('[click-to-claude] Alt+Shift+C to inspect an element')
})()
