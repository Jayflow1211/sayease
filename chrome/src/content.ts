import {
  dictateInsert,
  dictateText,
  firstLineCenter,
  isContentEditableCandidate,
  isDictationCandidate,
  needsOptionsPage,
  outerFieldEdge,
  widgetSpots,
  type EdgeBox,
  type Spots,
} from "./field.js"
import type { SwRequest, SwResponse } from "./protocol.js"

const COLLAPSE_MS = 3_000
const GEAR_MS = 5_000
const SHOW_MS = 100
const MAX_RECORDING_MS = 60_000
const DRAG_THRESHOLD_PX = 5

const EXCLUDED_EDITOR_SELECTOR = [
  ".kix-appview-editor",
  ".docs-texteventtarget-iframe",
  ".notion-page-content",
  ".CodeMirror",
  ".cm-editor",
  ".cm-content",
  ".monaco-editor",
  ".ace_editor",
].join(", ")

const BLOCK_TAGS = new Set(["DIV", "P", "LI", "BLOCKQUOTE", "PRE", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "ARTICLE"])

type TextControl = HTMLInputElement | HTMLTextAreaElement
type Field = TextControl | HTMLElement
type Mode = "hidden" | "dot" | "open" | "recording" | "transcribing"
type DragOffset = { dx: number; dy: number }

function install(): void {
  const host = document.createElement("div")
  host.style.cssText = [
    "all: initial",
    "position: fixed",
    "z-index: 2147483647",
    "top: 0",
    "left: 0",
    "width: 0",
    "height: 0",
    "overflow: visible",
    "pointer-events: none",
    "border: 0",
  ].join(" !important; ") + " !important;"
  const shadow = host.attachShadow({ mode: "closed" })
  const { dot, gear, close, mic, cluster } = buildWidget(shadow)
  document.documentElement.append(host)
  const buttons = [dot, gear, close, mic]

  let field: Field | null = null
  let savedRange: Range | null = null
  let mode: Mode = "hidden"
  let dismissed: Field | null = null
  let busy = false
  let stopWanted = false
  let collapseTimer = 0
  let gearTimer = 0
  let showTimer = 0
  let capTimer = 0
  let disabled = false
  let dragging = false
  let suppressClickUntil = 0
  const dragOffsets = new WeakMap<HTMLElement, DragOffset>()
  const site = siteHost()

  void chrome.storage.local.get("disabledSites").then((stored) => applySites(stored.disabledSites))
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && "disabledSites" in changes) applySites(changes.disabledSites.newValue)
  })
  if (window === window.top) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      const candidate = message as { target?: unknown; action?: unknown } | null
      if (candidate?.target !== "content" || candidate.action !== "host") return
      sendResponse({ host: site })
    })
  }

  function applySites(value: unknown): void {
    disabled = Array.isArray(value) && value.includes(site)
    if (!disabled) {
      const active = focusedField()
      if (active && mode === "hidden") watch(active)
      return
    }
    if (mode === "recording") void send({ target: "sw", action: "cancel" })
    if (mode !== "transcribing") {
      field = null
      savedRange = null
      setMode("hidden")
    }
  }

  for (const item of buttons) {
    item.tabIndex = -1
    item.addEventListener("pointerdown", (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.button === 0 && (item === mic || item === dot)) {
        startDrag(item, event)
      }
    })
    item.addEventListener("mousedown", (event) => {
      event.preventDefault()
      event.stopPropagation()
    })
    item.addEventListener("pointerenter", () => {
      if (dragging) return
      window.clearTimeout(collapseTimer)
      if (mode === "dot") setMode("open")
      else if (mode === "open") armGear()
    })
    item.addEventListener("pointerleave", () => {
      if (dragging || mode !== "open") return
      window.setTimeout(() => {
        if (dragging || mode !== "open" || buttons.some((button) => button.matches(":hover"))) return
        window.clearTimeout(gearTimer)
        gearTimer = 0
        armCollapse()
      }, 0)
    })
  }

  function startDrag(handle: HTMLButtonElement, downEvent: PointerEvent): void {
    const activeField = field
    if (!activeField) return
    const pointerId = downEvent.pointerId
    const startX = downEvent.clientX
    const startY = downEvent.clientY
    const initial = dragOffsets.get(activeField) ?? { dx: 0, dy: 0 }
    let moved = false

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      const deltaX = moveEvent.clientX - startX
      const deltaY = moveEvent.clientY - startY
      if (!moved) {
        if (Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD_PX) return
        moved = true
        dragging = true
        host.classList.add("dragging")
        window.clearTimeout(collapseTimer)
        clearGear()
        try {
          handle.setPointerCapture(pointerId)
        } catch {
          // Ignore pointer capture errors
        }
      }
      dragOffsets.set(activeField, { dx: initial.dx + deltaX, dy: initial.dy + deltaY })
      place()
    }

    const finish = (endEvent: PointerEvent): void => {
      if (endEvent.pointerId !== pointerId) return
      window.removeEventListener("pointermove", onMove, true)
      window.removeEventListener("pointerup", finish, true)
      window.removeEventListener("pointercancel", finish, true)
      if (!moved) return
      dragging = false
      host.classList.remove("dragging")
      suppressClickUntil = performance.now() + 250
      try {
        if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      } catch {
        // Ignore pointer capture errors
      }
      if (mode === "open" && !buttons.some((button) => button.matches(":hover"))) {
        armCollapse()
      }
    }

    window.addEventListener("pointermove", onMove, true)
    window.addEventListener("pointerup", finish, true)
    window.addEventListener("pointercancel", finish, true)
  }

  dot.addEventListener("click", (event) => {
    event.preventDefault()
    if (performance.now() < suppressClickUntil) {
      event.stopPropagation()
      return
    }
    if (mode === "dot") setMode("open")
  })
  gear.addEventListener("click", (event) => {
    event.preventDefault()
    if (performance.now() < suppressClickUntil) return
    void send({ target: "sw", action: "panel" })
  })
  close.addEventListener("click", (event) => {
    event.preventDefault()
    if (performance.now() < suppressClickUntil) return
    if (mode === "recording" || mode === "transcribing") return
    if (field) dragOffsets.delete(field)
    dismissed = field
    setMode("hidden")
  })
  mic.addEventListener("click", (event) => {
    event.preventDefault()
    if (performance.now() < suppressClickUntil) {
      event.stopPropagation()
      return
    }
    if (mode === "open") void begin()
    else if (mode === "recording") void end()
  })

  document.addEventListener("focusin", (event) => {
    const next = fieldFrom(event)
    if (next) watch(next)
  }, true)

  document.addEventListener("pointerdown", (event) => {
    const next = fieldFrom(event)
    if (next) watch(next)
  }, true)

  document.addEventListener("focusout", () => {
    window.setTimeout(() => {
      if (dragging || mode === "recording" || mode === "transcribing") return
      if (field && focusedField() === field) return
      dismissed = null
      const active = focusedField()
      if (active && !disabled) {
        if (active !== field) savedRange = null
        field = active
        setMode("dot")
        return
      }
      field = null
      savedRange = null
      setMode("hidden")
    }, 0)
  }, true)

  document.addEventListener("selectionchange", () => {
    if (!field || isTextControl(field)) return
    if (mode === "recording" || mode === "transcribing") return
    const nextRange = captureRange(field)
    if (nextRange) savedRange = nextRange
  })

  window.addEventListener("pagehide", () => {
    if (mode === "recording") void send({ target: "sw", action: "cancel" })
  })

  window.addEventListener("scroll", place, true)
  window.addEventListener("resize", place)
  window.visualViewport?.addEventListener("resize", place)
  window.visualViewport?.addEventListener("scroll", place)

  function setMode(next: Mode): void {
    const enteringOpen = next === "open" && mode !== "open"
    mode = next
    if (next !== "open") {
      window.clearTimeout(collapseTimer)
      clearGear()
    } else if (enteringOpen) {
      clearGear()
      armGear()
    }
    dot.classList.toggle("show", next === "dot")
    cluster.classList.toggle("show", next === "open" || next === "recording" || next === "transcribing")
    mic.classList.toggle("recording", next === "recording")
    mic.classList.toggle("transcribing", next === "transcribing")
    mic.setAttribute("aria-label", next === "recording" ? "Stop recording" : "Start recording")
    place()
  }

  function place(): void {
    if (!field || mode === "hidden") return
    if (!field.isConnected) {
      if (mode === "recording") void end()
      else if (mode !== "transcribing") setMode("hidden")
      return
    }
    const own = field.getBoundingClientRect()
    if (own.width < 4 || own.height < 4) return
    const box = visibleFieldBox(field)
    const computed = getComputedStyle(field)
    const lineHeight = Number.parseFloat(computed.lineHeight)
    const fontSize = Number.parseFloat(computed.fontSize)
    const singleLine = field instanceof HTMLInputElement
    const offset = dragOffsets.get(field) ?? { dx: 0, dy: 0 }
    const baseFirstLine = singleLine
      ? box.top + box.height / 2
      : firstLineCenter(
        { top: own.top, height: own.height },
        {
          singleLine: false,
          borderTop: Number.parseFloat(computed.borderTopWidth) || 0,
          paddingTop: Number.parseFloat(computed.paddingTop) || 0,
          lineHeight: Number.isFinite(lineHeight) ? lineHeight : (Number.isFinite(fontSize) ? fontSize * 1.2 : 20),
        },
      )
    const spots = widgetSpots(
      {
        left: box.left + offset.dx,
        firstLineCenter: baseFirstLine + offset.dy,
      },
      {
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight,
      },
    )
    move(dot, spots.dot)
    move(gear, spots.gear)
    move(close, spots.close)
    move(mic, spots.mic)
  }

  async function begin(): Promise<void> {
    if (busy || !field) return
    if (!isTextControl(field)) {
      const range = captureRange(field)
      if (range) savedRange = range
    }
    busy = true
    stopWanted = false
    window.clearTimeout(collapseTimer)
    setMode("recording")
    const result = await send({ target: "sw", action: "start" })
    busy = false
    if (!result.ok) {
      setMode("open")
      armCollapse()
      if (needsOptionsPage(result.error)) void send({ target: "sw", action: "options" })
      return
    }
    capTimer = window.setTimeout(() => {
      if (mode === "recording") void end()
    }, MAX_RECORDING_MS)
    if (stopWanted) void end()
  }

  async function end(): Promise<void> {
    if (mode !== "recording") return
    if (busy) {
      stopWanted = true
      return
    }
    busy = true
    window.clearTimeout(capTimer)
    const target = field
    const targetRange = savedRange
    setMode("transcribing")
    const result = await send({ target: "sw", action: "stop" })
    busy = false
    if (result.ok && result.text && target?.isConnected) {
      try {
        write(target, result.text, targetRange)
        if (!isTextControl(target)) savedRange = captureRange(target)
      } catch (error) {
        console.warn(`SayEase: writing the text failed: ${error instanceof Error ? error.message : error}`)
      }
    }
    if (target && focusedField() === target) {
      setMode("open")
      armCollapse()
    } else {
      field = null
      savedRange = null
      setMode("hidden")
    }
    if (!result.ok && needsOptionsPage(result.error)) void send({ target: "sw", action: "options" })
  }

  function armGear(): void {
    if (dragging || mode !== "open" || gear.classList.contains("ready") || gearTimer) return
    gearTimer = window.setTimeout(() => {
      gearTimer = 0
      if (mode === "open" && !dragging) gear.classList.add("ready")
    }, GEAR_MS)
  }

  function clearGear(): void {
    window.clearTimeout(gearTimer)
    gearTimer = 0
    gear.classList.remove("ready")
  }

  function armCollapse(): void {
    window.clearTimeout(collapseTimer)
    collapseTimer = window.setTimeout(() => {
      if (!dragging && mode === "open" && !buttons.some((item) => item.matches(":hover"))) setMode("dot")
    }, COLLAPSE_MS)
  }

  async function send(message: SwRequest): Promise<SwResponse> {
    if (!chrome.runtime?.id) {
      host.remove()
      return { ok: false, error: "SayEase was reloaded. Refresh this page to use it again." }
    }
    return call(message)
  }

  function watch(next: Field): void {
    if (disabled) return
    if ((mode === "recording" || mode === "transcribing") && next !== field) return
    if (next !== field) savedRange = null
    field = next
    if (next === dismissed) return
    window.clearTimeout(showTimer)
    if (mode === "hidden") {
      showTimer = window.setTimeout(() => {
        if (focusedField() === field && mode === "hidden") setMode("dot")
      }, SHOW_MS)
      return
    }
    place()
  }

  const current = focusedField()
  if (current) watch(current)
}

function isTextControl(field: Field): field is TextControl {
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
}

function write(field: Field, transcript: string, savedRange: Range | null): void {
  if (isTextControl(field)) {
    writeTextControl(field, transcript)
    return
  }
  writeContentEditable(field, transcript, savedRange)
}

function writeTextControl(field: TextControl, transcript: string): void {
  const selectable = field.selectionStart !== null
  const start = field.selectionStart ?? field.value.length
  const end = field.selectionEnd ?? start
  const inserted = dictateInsert(field.value, start, end, transcript)
  if (!inserted) return
  field.focus()
  if (selectable) {
    const caret = Math.max(start, end)
    field.setSelectionRange(caret, caret)
    if (document.execCommand("insertText", false, inserted.text)) return
  }
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, inserted.value)
  if (selectable) field.setSelectionRange(inserted.caret, inserted.caret)
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: inserted.text }))
}

function writeContentEditable(field: HTMLElement, transcript: string, savedRange: Range | null): void {
  field.focus()
  const selection = getSelectionFor(field)
  if (!selection) return

  const range = restoreRange(field, selection, savedRange)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)

  const before = textBeforeCaret(field, range)
  const text = dictateText(before, transcript)
  if (!text) return

  const beforeSnapshot = field.textContent ?? ""

  if (document.execCommand("insertText", false, text) && (field.textContent ?? "") !== beforeSnapshot) {
    return
  }

  try {
    const dt = new DataTransfer()
    dt.setData("text/plain", text)
    const paste = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    })
    field.dispatchEvent(paste)
    if ((field.textContent ?? "") !== beforeSnapshot) return
  } catch {
    // Fall through to direct Range insertion
  }

  const liveRange = restoreRange(field, selection, range)
  liveRange.collapse(false)
  const fragment = document.createDocumentFragment()
  const lines = text.split(/\r?\n/)
  let lastNode: Node | null = null
  lines.forEach((line, index) => {
    if (index > 0) {
      const br = document.createElement("br")
      fragment.append(br)
      lastNode = br
    }
    if (line.length > 0) {
      const textNode = document.createTextNode(line)
      fragment.append(textNode)
      lastNode = textNode
    }
  })
  liveRange.insertNode(fragment)
  if (lastNode) {
    liveRange.setStartAfter(lastNode)
    liveRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(liveRange)
  }
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
}

function getSelectionFor(field: HTMLElement): Selection | null {
  const root = field.getRootNode()
  if (root instanceof ShadowRoot && "getSelection" in root) {
    const shadowSel = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.()
    if (shadowSel) return shadowSel
  }
  return window.getSelection()
}

function captureRange(field: HTMLElement): Range | null {
  const selection = getSelectionFor(field)
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!field.contains(range.endContainer)) return null
  return range.cloneRange()
}

function restoreRange(field: HTMLElement, selection: Selection, savedRange: Range | null): Range {
  if (savedRange && field.contains(savedRange.endContainer)) {
    return savedRange.cloneRange()
  }
  if (selection.rangeCount > 0) {
    const current = selection.getRangeAt(0)
    if (field.contains(current.endContainer)) return current.cloneRange()
  }
  const fallback = document.createRange()
  fallback.selectNodeContents(field)
  fallback.collapse(false)
  return fallback
}

function textBeforeCaret(field: HTMLElement, caretRange: Range): string {
  try {
    const { endContainer, endOffset } = caretRange
    if (endContainer instanceof HTMLElement) {
      if (endOffset === 0) {
        if (endContainer === field || BLOCK_TAGS.has(endContainer.tagName)) return "\n"
      } else {
        const prev = endContainer.childNodes[endOffset - 1]
        if (!prev || prev.nodeName === "BR" || (prev instanceof HTMLElement && BLOCK_TAGS.has(prev.tagName))) {
          return "\n"
        }
      }
    } else if (endContainer.nodeType === Node.TEXT_NODE && endOffset === 0) {
      let current: Node | null = endContainer
      while (current && current !== field) {
        if (current.previousSibling) {
          const sibling = current.previousSibling
          if (sibling.nodeName === "BR" || (sibling instanceof HTMLElement && BLOCK_TAGS.has(sibling.tagName))) {
            return "\n"
          }
          break
        }
        const parent: HTMLElement | null = current.parentElement
        if (parent && parent !== field && BLOCK_TAGS.has(parent.tagName)) {
          return "\n"
        }
        current = parent
      }
    }
    const pre = document.createRange()
    pre.selectNodeContents(field)
    pre.setEnd(endContainer, endOffset)
    return pre.toString()
  } catch {
    return ""
  }
}

async function call(message: SwRequest): Promise<SwResponse> {
  const result = await request(message)
  if (!result.ok) console.warn(`SayEase: ${message.action} failed: ${result.error}`)
  return result
}

async function request(message: SwRequest): Promise<SwResponse> {
  try {
    const response = await chrome.runtime.sendMessage(message)
    if (typeof response === "object" && response !== null && "ok" in response) {
      const candidate = response as { ok?: unknown; error?: unknown; text?: unknown }
      if (candidate.ok === true) return { ok: true, text: typeof candidate.text === "string" ? candidate.text : undefined }
      if (typeof candidate.error === "string" && candidate.error) return { ok: false, error: candidate.error }
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Recording failed" }
  }
  return { ok: false, error: "Recording failed" }
}

function siteHost(): string {
  let host = location.hostname
  try {
    host = window.top?.location.hostname || host
  } catch {
    const origins = location.ancestorOrigins
    if (origins?.length) host = new URL(origins[origins.length - 1]).hostname
  }
  return host.replace(/^www\./, "")
}

function focusedField(): Field | null {
  let node: Element | null = document.activeElement
  const seen = new Set<Element>()
  while (node && !seen.has(node)) {
    seen.add(node)
    const resolved = resolveField(node)
    if (resolved) return resolved
    node = node.shadowRoot?.activeElement ?? null
  }
  return null
}

function fieldFrom(event: Event): Field | null {
  for (const node of event.composedPath()) {
    const resolved = resolveField(node)
    if (resolved) return resolved
  }
  return null
}

function resolveField(value: EventTarget | null): Field | null {
  if (value instanceof HTMLTextAreaElement) {
    return isDictationCandidate("textarea", "", value.disabled, value.readOnly) ? value : null
  }
  if (value instanceof HTMLInputElement) {
    return isDictationCandidate("input", value.type, value.disabled, value.readOnly) ? value : null
  }
  if (!(value instanceof HTMLElement) || !value.isContentEditable) return null

  let root: HTMLElement = value
  while (root.parentElement?.isContentEditable) {
    root = root.parentElement
  }

  const readOnly = root.getAttribute("aria-readonly") === "true" || root.getAttribute("aria-disabled") === "true"
  const excluded = isExcludedEditor(root)
  const ok = isContentEditableCandidate(
    root.tagName.toLowerCase(),
    root.getAttribute("contenteditable"),
    root.isContentEditable,
    readOnly,
    excluded,
  )
  return ok ? root : null
}

function isExcludedEditor(root: HTMLElement): boolean {
  const host = location.hostname
  if (host === "docs.google.com") return true
  if (root.matches(EXCLUDED_EDITOR_SELECTOR) || root.closest(EXCLUDED_EDITOR_SELECTOR) !== null) return true
  return false
}

function visibleFieldBox(field: HTMLElement): EdgeBox {
  let box = edgeBox(field.getBoundingClientRect())
  let node = field.parentElement
  while (node && node !== document.body && node !== document.documentElement) {
    const step = outerFieldEdge(box, edgeBox(node.getBoundingClientRect()), fieldChrome(getComputedStyle(node)))
    box = step.box
    if (step.stop) break
    node = node.parentElement
  }
  return box
}

function edgeBox(rect: { left: number; top: number; right: number; bottom: number; width: number; height: number }): EdgeBox {
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
}

function fieldChrome(style: CSSStyleDeclaration): boolean {
  const radius = Number.parseFloat(style.borderTopLeftRadius) || 0
  const bordered = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth]
    .some((value) => (Number.parseFloat(value) || 0) > 0)
  const painted = style.backgroundColor !== "transparent" && style.backgroundColor !== "rgba(0, 0, 0, 0)"
  return radius >= 4 || bordered || painted || style.boxShadow !== "none"
}

function move(element: HTMLElement, spot: Spots[keyof Spots]): void {
  element.style.left = `${spot.x}px`
  element.style.top = `${spot.y}px`
  element.style.width = `${spot.size}px`
  element.style.height = `${spot.size}px`
}

function buildWidget(shadow: ShadowRoot): {
  dot: HTMLButtonElement
  gear: HTMLButtonElement
  close: HTMLButtonElement
  mic: HTMLButtonElement
  cluster: HTMLElement
} {
  const style = document.createElement("style")
  style.textContent = WIDGET_CSS
  const dot = control("dot", "Voice input")
  const cluster = document.createElement("div")
  cluster.id = "cluster"
  const gear = control("gear", "Settings")
  gear.append(icon("0 0 24 24", "15", gearPath()))
  const close = control("close", "Close")
  close.append(icon("0 0 24 24", "10", closePath()))
  const mic = control("mic", "Start recording")
  const red = document.createElement("span")
  red.className = "red"
  const spin = document.createElement("span")
  spin.className = "spin"
  mic.append(icon("0 0 24 24", "18", micParts()), red, spin)
  cluster.append(gear, mic, close)
  shadow.append(style, dot, cluster)
  return { dot, gear, close, mic, cluster }
}

function control(id: string, label: string): HTMLButtonElement {
  const button = document.createElement("button")
  button.id = id
  button.type = "button"
  button.setAttribute("aria-label", label)
  return button
}

function icon(viewBox: string, size: string, children: SVGElement[]): SVGElement {
  const node = svg("svg", { viewBox, width: size, height: size, "aria-hidden": "true" })
  if (size === "18") node.setAttribute("class", "glyph")
  node.append(...children)
  return node
}

function gearPath(): SVGElement[] {
  return [svg("path", { fill: "currentColor", d: "M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.23.4.32.64.22l2.39-.96c.5.4 1.05.72 1.63.94l.36 2.54c.05.24.26.42.5.42h3.84c.24 0 .45-.18.5-.42l.36-2.54c.58-.22 1.13-.54 1.63-.94l2.39.96c.24.1.51 0 .64-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" })]
}

function closePath(): SVGElement[] {
  return [svg("path", { d: "M6 6l12 12M18 6L6 18", fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round" })]
}

function micParts(): SVGElement[] {
  return [
    svg("rect", { x: "9", y: "3", width: "6", height: "10", rx: "3", fill: "currentColor" }),
    svg("path", { d: "M7 11a5 5 0 0 0 10 0", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }),
    svg("path", { d: "M12 16v3.5M9 19.5h6", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }),
  ]
}

function svg(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  return node
}

const WIDGET_CSS = `
  :host { all: initial; }
  button {
    position: fixed;
    margin: 0;
    padding: 0;
    border: 0;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    background: #fff;
    color: #1c1c1c;
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    cursor: pointer;
    touch-action: none;
    user-select: none;
    pointer-events: none;
    opacity: 0;
    transform: scale(0.6);
    transition: opacity 0.3s ease, transform 0.3s ease;
  }
  :host(.dragging) button {
    cursor: grabbing;
    transition: none;
  }
  button svg { display: block; }
  #cluster.show button {
    pointer-events: auto;
    opacity: 1;
    transform: scale(1);
  }
  #cluster.show #gear {
    pointer-events: none;
    opacity: 0;
    transform: scale(0.6);
  }
  #cluster.show #gear.ready {
    pointer-events: auto;
    opacity: 1;
    transform: scale(1);
  }
  #close {
    z-index: 1;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
  }
  #dot {
    background: #3ee680;
    box-shadow: 0 0 0 0 rgba(62, 230, 128, 0.2);
    transition: opacity 0.1s linear;
    transform: none;
  }
  #dot.show {
    pointer-events: auto;
    opacity: 1;
    animation: dot-breathe 2.6s ease-in-out infinite;
  }
  #mic > * { grid-area: 1 / 1; }
  #mic .glyph { transition: opacity 0.25s linear; }
  #mic .red {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #ff2d2d;
    opacity: 0;
    transform: scale(0.4);
    transition: opacity 0.35s ease, transform 0.35s ease;
  }
  #mic .spin {
    width: 28px;
    height: 28px;
    box-sizing: border-box;
    border: 2.5px solid rgba(62, 230, 128, 0.28);
    border-top-color: #3ee680;
    border-radius: 50%;
    opacity: 0;
  }
  #mic.recording .glyph { opacity: 0; }
  #mic.recording .red {
    opacity: 1;
    transform: scale(1);
    animation: breathe 1.1s ease-in-out infinite;
  }
  #mic.transcribing { cursor: default; }
  #mic.transcribing .spin {
    opacity: 1;
    animation: spin 0.9s linear infinite;
  }
  @keyframes dot-breathe {
    0%, 100% { box-shadow: 0 0 0 0 rgba(62, 230, 128, 0.2); }
    50% { box-shadow: 0 0 3.5px 3.5px rgba(62, 230, 128, 0.95); }
  }
  @keyframes breathe {
    0%, 100% { box-shadow: 0 0 5px 2px rgba(255, 45, 45, 0.75); }
    50% { box-shadow: 0 0 14px 7px rgba(255, 45, 45, 0.35); }
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    #dot.show { animation: none; box-shadow: 0 0 3.5px 2px rgba(62, 230, 128, 0.8); }
    #mic.recording .red { animation: none; }
    #mic.transcribing .spin { animation: none; }
  }
`

if (document.documentElement) install()
