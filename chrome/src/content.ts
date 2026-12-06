import {
  createRightAltTracker,
  dictateInsert,
  dictateText,
  dictionaryCandidate,
  firstLineCenter,
  isContentEditableCandidate,
  isDictationCandidate,
  needsOptionsPage,
  outerFieldEdge,
  polishAnchorSpots,
  replaceTextControl,
  widgetSpots,
  type EdgeBox,
  type Spots,
} from "./field.js"
import type { RewriteMode, SwRequest, SwResponse } from "./protocol.js"

const COLLAPSE_MS = 3_000
const POST_DICTATION_COLLAPSE_MS = 6_000
const UNDO_MS = 10_000
const POST_HOVER_MS = 5_000
const FLASH_MS = 900
const GEAR_MS = 5_000
const SHOW_MS = 100
const MAX_RECORDING_MS = 180_000
const DRAG_THRESHOLD_PX = 5
const POLISH_SELECTION_STYLE_ID = "sayease-polish-selection-style"
const POLISH_ATTR = "data-sayease-polish"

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
type PolishTarget =
  | { kind: "text"; field: TextControl; start: number; end: number; text: string }
  | { kind: "editable"; field: HTMLElement; range: Range; text: string }
type UndoState = { field: Field; target: PolishTarget; originalText: string }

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
  const { dot, gear, close, mic, polish, undo, menu, menuDict, menuDictBadge, menuDictSub, menuNote, highlights, cluster } = buildWidget(shadow)
  document.documentElement.append(host)
  const clusterButtons = [dot, gear, close, mic]
  const polishButtons = [polish, undo]
  const buttons = [...clusterButtons, ...polishButtons]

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
  let undoTimer = 0
  let flashTimer = 0
  let generatedHintTimer = 0
  let disabled = false
  let dragging = false
  let suppressClickUntil = 0
  let lastGenerated: PolishTarget | null = null
  let generatedHintActive = false
  let polishTarget: PolishTarget | null = null
  let polishMenuOpen = false
  let rewriting = false
  let lastUndo: UndoState | null = null
  const dragOffsets = new WeakMap<HTMLElement, DragOffset>()
  const rightAlt = createRightAltTracker()
  const site = siteHost()
  let knownVocab = new Set<string>()
  let vocabCandidate: string | null = null
  let vocabBusy = false
  let lastUnsavedKey: string | null = null

  const applyVocab = (value: unknown): void => {
    const list = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
    knownVocab = new Set(list.map((item) => item.trim().toLowerCase()).filter(Boolean))
    if (polishMenuOpen && polishTarget) syncMenuVocab(polishTarget.text)
  }

  void chrome.storage.local.get(["disabledSites", "vocabulary"]).then((stored) => {
    applySites(stored.disabledSites)
    applyVocab(stored.vocabulary)
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && "disabledSites" in changes) applySites(changes.disabledSites.newValue)
    if (area === "local" && "vocabulary" in changes) applyVocab(changes.vocabulary.newValue)
  })
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const candidate = message as { target?: unknown; action?: unknown } | null
    if (candidate?.target !== "content") return
    if (candidate.action === "host" && window === window.top) {
      sendResponse({ host: site })
      return
    }
    if (candidate.action === "toggle-dictation") {
      if (toggleDictation()) sendResponse({ handled: true })
    }
  })

  function toggleDictation(): boolean {
    if (mode === "recording") {
      void end()
      return true
    }
    if (mode === "transcribing" || rewriting) {
      return true
    }
    if (disabled) return false
    const active = focusedField()
    if (!active) return false
    if (active !== field) {
      closePolishMenu()
      clearUndo()
      clearGeneratedHint(false)
      savedRange = null
      lastGenerated = null
      field = active
    }
    dismissed = null
    window.clearTimeout(showTimer)
    if (polishMenuOpen) closePolishMenu()
    setMode("open")
    void begin()
    return true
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
      closePolishMenu()
      clearUndo()
      clearGeneratedHint()
      lastGenerated = null
      field = null
      savedRange = null
      setMode("hidden")
    }
  }

  function isClusterHovered(): boolean {
    return clusterButtons.some((button) => button.matches(":hover"))
  }

  function isPolishHovered(): boolean {
    return polishButtons.some((button) => button.matches(":hover")) || menu.matches(":hover")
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
  }

  for (const item of clusterButtons) {
    item.addEventListener("pointerenter", () => {
      if (dragging) return
      window.clearTimeout(collapseTimer)
      if (mode === "dot") setMode("open")
      else if (mode === "open") armGear()
    })
    item.addEventListener("pointerleave", () => {
      if (dragging || mode !== "open" || polishMenuOpen || rewriting) return
      window.setTimeout(() => {
        if (dragging || mode !== "open" || polishMenuOpen || rewriting || isClusterHovered()) return
        window.clearTimeout(gearTimer)
        gearTimer = 0
        armCollapse()
      }, 0)
    })
  }

  for (const item of polishButtons) {
    item.addEventListener("pointerenter", () => {
      window.clearTimeout(generatedHintTimer)
      window.clearTimeout(undoTimer)
    })
    item.addEventListener("pointerleave", () => {
      window.setTimeout(() => {
        if (polishMenuOpen || rewriting || isPolishHovered()) return
        if (generatedHintActive) armGeneratedHint(POST_HOVER_MS)
        if (lastUndo) scheduleUndoExpiry(POST_HOVER_MS)
      }, 0)
    })
  }

  menu.addEventListener("pointerenter", () => {
    window.clearTimeout(generatedHintTimer)
    window.clearTimeout(undoTimer)
  })
  menu.addEventListener("pointerleave", () => {
    window.setTimeout(() => {
      if (polishMenuOpen || rewriting || isPolishHovered()) return
      if (generatedHintActive) armGeneratedHint(POST_HOVER_MS)
      if (lastUndo) scheduleUndoExpiry(POST_HOVER_MS)
    }, 0)
  })

  menu.addEventListener("pointerdown", (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  menu.addEventListener("mousedown", (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  menu.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    const targetEl = event.target as HTMLElement | null
    if (targetEl?.closest("#polish-dict")) {
      void toggleCurrentVocab()
      return
    }
    const option = targetEl?.closest<HTMLButtonElement>("[data-mode]")
    const selectedMode = option?.dataset.mode as RewriteMode | undefined
    if (!selectedMode) return
    void runPolish(selectedMode)
  })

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
      if (mode === "open" && !polishMenuOpen && !rewriting && !isClusterHovered()) {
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
    if (mode === "recording" || mode === "transcribing" || rewriting) return
    closePolishMenu()
    clearUndo()
    clearGeneratedHint()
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
    if (rewriting) return
    if (polishMenuOpen) closePolishMenu()
    if (mode === "open") void begin()
    else if (mode === "recording") void end()
  })
  polish.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (performance.now() < suppressClickUntil || rewriting) return
    if (mode === "hidden" || mode === "recording" || mode === "transcribing") return
    if (polishMenuOpen) {
      closePolishMenu()
      return
    }
    openPolishMenu()
  })
  undo.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (performance.now() < suppressClickUntil || rewriting) return
    performUndo()
  })

  document.addEventListener("focusin", (event) => {
    const next = fieldFrom(event)
    if (next) watch(next)
  }, true)

  document.addEventListener("pointerdown", (event) => {
    if (polishMenuOpen && !event.composedPath().includes(host)) {
      closePolishMenu()
    }
    const next = fieldFrom(event)
    if (next) watch(next)
  }, true)

  window.addEventListener("keydown", (event) => {
    if (event.code === "AltRight") {
      const canToggle = mode === "recording" || (!disabled && Boolean(focusedField()))
      if (canToggle && rightAlt.onKeyDown(event)) {
        event.preventDefault()
      }
      return
    }
    rightAlt.onKeyDown(event)
    if (event.key === "Escape") {
      if (polishMenuOpen) {
        event.preventDefault()
        closePolishMenu()
        return
      }
      if (mode === "recording" && !busy) {
        event.preventDefault()
        window.clearTimeout(capTimer)
        void send({ target: "sw", action: "cancel" })
        setMode("open")
        armCollapse()
      }
    }
  }, true)

  window.addEventListener("keyup", (event) => {
    if (rightAlt.onKeyUp(event)) {
      if (toggleDictation()) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
  }, true)

  window.addEventListener("blur", () => rightAlt.reset())

  document.addEventListener("input", (event) => {
    if (!field || rewriting) return
    const target = fieldFrom(event)
    if (target !== field) return
    if (lastUndo && lastUndo.field === field) clearUndo()
    if (generatedHintActive) clearGeneratedHint()
    if (polishMenuOpen) closePolishMenu()
    place()
  }, true)

  document.addEventListener("focusout", () => {
    window.setTimeout(() => {
      if (dragging || mode === "recording" || mode === "transcribing" || polishMenuOpen || rewriting) return
      if (field && focusedField() === field) return
      dismissed = null
      closePolishMenu()
      clearUndo()
      clearGeneratedHint()
      const active = focusedField()
      if (active && !disabled) {
        if (active !== field) {
          savedRange = null
          lastGenerated = null
        }
        field = active
        setMode("dot")
        return
      }
      field = null
      savedRange = null
      lastGenerated = null
      setMode("hidden")
    }, 0)
  }, true)

  const handleSelectionUpdate = (): void => {
    if (!field || mode === "recording" || mode === "transcribing" || rewriting) return
    if (!isTextControl(field)) {
      const nextRange = captureRange(field)
      if (nextRange) savedRange = nextRange
    }
    const manual = manualSelectionTarget(field)
    if (manual) {
      if (generatedHintActive) clearGeneratedHint(false)
      if (polishMenuOpen) {
        polishTarget = manual
        applyPolishHighlight(manual)
        syncMenuVocab(manual.text)
        setMenuNote("")
      } else {
        ensureSelectionStyle()
        field.setAttribute(POLISH_ATTR, "1")
      }
    } else if (!polishMenuOpen && !rewriting) {
      field.removeAttribute(POLISH_ATTR)
    }
    place()
  }

  document.addEventListener("selectionchange", handleSelectionUpdate)
  document.addEventListener("mouseup", () => {
    if (field && isTextControl(field)) handleSelectionUpdate()
  }, true)
  document.addEventListener("keyup", () => {
    if (field && isTextControl(field)) handleSelectionUpdate()
  }, true)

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
    if (next === "hidden" || next === "recording" || next === "transcribing") {
      if (polishMenuOpen) closePolishMenu()
      clearGeneratedHint(false)
      if (field && !rewriting) field.removeAttribute(POLISH_ATTR)
    }
    dot.classList.toggle("show", next === "dot")
    cluster.classList.toggle("show", next === "open" || next === "recording" || next === "transcribing")
    mic.classList.toggle("recording", next === "recording")
    mic.classList.toggle("transcribing", next === "transcribing")
    mic.setAttribute("aria-label", next === "recording" ? "Stop recording" : "Start recording")
    place()
  }

  function activePolishAnchor(): PolishTarget | null {
    if (!field || !field.isConnected) return null
    if (mode === "hidden" || mode === "recording" || mode === "transcribing") return null
    if ((polishMenuOpen || rewriting) && polishTarget && polishTarget.field === field) {
      return polishTarget
    }
    const manual = manualSelectionTarget(field)
    if (manual) return manual
    if (generatedHintActive && lastGenerated && lastGenerated.field === field) {
      const valid = validateTarget(lastGenerated)
      if (valid) return valid
    }
    if (lastUndo && lastUndo.field === field) {
      const valid = validateTarget(lastUndo.target)
      if (valid) return valid
    }
    return null
  }

  function syncPolishButton(hasAnchor: boolean): void {
    const showPolish = Boolean(
      field &&
      mode !== "hidden" &&
      mode !== "recording" &&
      mode !== "transcribing" &&
      (rewriting || polishMenuOpen || hasAnchor),
    )
    polish.classList.toggle("ready", showPolish)
    polish.classList.toggle("active", polishMenuOpen)
    polish.classList.toggle("busy", rewriting)
    const hasManualSelection = Boolean(field && manualSelectionTarget(field))
    const showUndo = Boolean(
      showPolish &&
      !rewriting &&
      !polishMenuOpen &&
      !hasManualSelection &&
      lastUndo &&
      lastUndo.field === field,
    )
    undo.classList.toggle("ready", showUndo)
  }

  function place(): void {
    if (!field || mode === "hidden") {
      syncPolishButton(false)
      return
    }
    if (!field.isConnected) {
      if (mode === "recording") void end()
      else if (mode !== "transcribing") setMode("hidden")
      syncPolishButton(false)
      return
    }
    const own = field.getBoundingClientRect()
    if (own.width < 4 || own.height < 4) {
      syncPolishButton(false)
      return
    }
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
    const viewport = {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: document.documentElement.clientHeight || window.innerHeight,
    }
    const spots = widgetSpots(
      {
        left: box.left + offset.dx,
        firstLineCenter: baseFirstLine + offset.dy,
      },
      viewport,
    )
    move(dot, spots.dot)
    move(gear, spots.gear)
    move(close, spots.close)
    move(mic, spots.mic)

    const anchor = activePolishAnchor()
    const anchorBox = anchor ? targetSelectionBox(anchor) : null
    if (anchor && anchorBox) {
      const anchorSpots = polishAnchorSpots(anchorBox, viewport, {
        width: 224,
        height: menu.offsetHeight || 224,
      })
      move(polish, anchorSpots.polish)
      move(undo, anchorSpots.undo)
      if (polishMenuOpen) {
        menu.style.left = `${anchorSpots.menu.x}px`
        menu.style.top = `${anchorSpots.menu.y}px`
      }
      syncPolishButton(true)
    } else {
      syncPolishButton(false)
    }
    if (polishTarget && (polishMenuOpen || rewriting)) renderEditableHighlight(highlights, polishTarget)
  }

  function openPolishMenu(): void {
    if (!field) return
    const target = activePolishAnchor() ?? resolvePolishTarget(field, lastGenerated)
    if (!target) return
    window.clearTimeout(collapseTimer)
    window.clearTimeout(generatedHintTimer)
    window.clearTimeout(undoTimer)
    polishTarget = target
    polishMenuOpen = true
    lastUnsavedKey = null
    setMenuNote("")
    syncMenuVocab(target.text)
    selectPolishTarget(target)
    applyPolishHighlight(target)
    menu.classList.add("show")
    place()
  }

  function syncMenuVocab(text: string): void {
    const candidate = dictionaryCandidate(text)
    vocabCandidate = candidate
    if (!candidate) {
      menuDict.disabled = true
      menuDict.classList.add("placeholder")
      menuDict.classList.remove("saved", "unsaved")
      menuDictBadge.hidden = true
      menuDictSub.textContent = "Select a word or short phrase"
      return
    }
    const key = candidate.toLowerCase()
    const saved = knownVocab.has(key)
    const showUnsaved = !saved && lastUnsavedKey === key
    menuDict.disabled = false
    menuDict.classList.remove("placeholder")
    menuDict.classList.toggle("saved", saved)
    menuDict.classList.toggle("unsaved", showUnsaved)
    if (saved) {
      menuDictBadge.hidden = false
      menuDictBadge.textContent = "Saved"
      menuDictSub.textContent = `Click to unsave "${candidate}"`
    } else if (showUnsaved) {
      menuDictBadge.hidden = false
      menuDictBadge.textContent = "Unsave"
      menuDictSub.textContent = `Save "${candidate}" for voice`
    } else {
      menuDictBadge.hidden = true
      menuDictSub.textContent = `Save "${candidate}" for voice`
    }
  }

  async function toggleCurrentVocab(): Promise<void> {
    if (!vocabCandidate || vocabBusy) return
    const term = vocabCandidate
    const key = term.toLowerCase()
    const currentlySaved = knownVocab.has(key)
    vocabBusy = true
    const result = await send({ target: "sw", action: currentlySaved ? "remove-vocab" : "add-vocab", term })
    vocabBusy = false
    if (result.ok) {
      if (currentlySaved) {
        knownVocab.delete(key)
        lastUnsavedKey = key
      } else {
        knownVocab.add(key)
        lastUnsavedKey = null
      }
      if (polishTarget) syncMenuVocab(polishTarget.text)
    }
  }

  function closePolishMenu(): void {
    polishMenuOpen = false
    menu.classList.remove("show")
    setMenuNote("")
    if (!rewriting) {
      const targetField = polishTarget?.field ?? field
      clearPolishHighlight(highlights, targetField)
      polishTarget = null
      if (field && manualSelectionTarget(field)) {
        ensureSelectionStyle()
        field.setAttribute(POLISH_ATTR, "1")
      }
      if (!isPolishHovered()) {
        if (generatedHintActive) armGeneratedHint(POST_HOVER_MS)
        if (lastUndo) scheduleUndoExpiry(POST_HOVER_MS)
      }
    }
    place()
  }

  function setMenuNote(text: string, isError = false): void {
    menuNote.textContent = text
    menuNote.classList.toggle("error", isError)
    menuNote.hidden = !text
  }

  function applyPolishHighlight(target: PolishTarget): void {
    window.clearTimeout(flashTimer)
    highlights.classList.remove("flash", "pulsing")
    ensureSelectionStyle()
    if (target.kind === "text") {
      highlights.replaceChildren()
      target.field.setAttribute(POLISH_ATTR, "1")
      return
    }
    target.field.setAttribute(POLISH_ATTR, "overlay")
    renderEditableHighlight(highlights, target)
  }

  async function runPolish(selectedMode: RewriteMode): Promise<void> {
    if (rewriting || !field || !polishTarget) return
    const target = polishTarget
    const liveText = readTargetText(target)
    if (!liveText.trim()) {
      closePolishMenu()
      return
    }

    rewriting = true
    clearUndo()
    polishMenuOpen = false
    menu.classList.remove("show")
    setMenuNote("")
    highlights.classList.add("pulsing")
    place()

    const result = await send({ target: "sw", action: "rewrite", mode: selectedMode, text: liveText })
    highlights.classList.remove("pulsing")

    if (!result.ok || !result.text) {
      rewriting = false
      clearPolishHighlight(highlights, target.field)
      if (target.field.isConnected && field === target.field) {
        polishTarget = target
        polishMenuOpen = true
        applyPolishHighlight(target)
        menu.classList.add("show")
        setMenuNote(result.ok ? "Polish returned empty text." : result.error, true)
        place()
      } else {
        polishTarget = null
        place()
      }
      return
    }

    clearPolishHighlight(highlights, target.field)
    polishTarget = null
    let replaced: PolishTarget | null = null
    if (target.field.isConnected) {
      replaced = replaceTarget(target, result.text)
    }
    rewriting = false
    if (replaced && target.field.isConnected) {
      lastGenerated = replaced
      if (!isTextControl(target.field)) savedRange = captureRange(target.field)
      if (result.text.trim() !== liveText.trim()) {
        armUndo({ field: target.field, target: replaced, originalText: liveText })
      }
      armGeneratedHint(UNDO_MS)
      flashReplacedTarget(replaced)
    }
    if (field && focusedField() === field) {
      place()
      if (mode === "open") armCollapse(POST_DICTATION_COLLAPSE_MS)
    } else {
      place()
    }
  }

  function flashReplacedTarget(target: PolishTarget): void {
    window.clearTimeout(flashTimer)
    if (target.kind !== "editable") return
    highlights.classList.remove("pulsing")
    renderEditableHighlight(highlights, target)
    highlights.classList.add("flash")
    flashTimer = window.setTimeout(() => {
      highlights.classList.remove("flash")
      if (!polishMenuOpen && !rewriting) highlights.replaceChildren()
    }, FLASH_MS)
  }

  function armGeneratedHint(delayMs = POST_DICTATION_COLLAPSE_MS): void {
    window.clearTimeout(generatedHintTimer)
    generatedHintActive = true
    generatedHintTimer = window.setTimeout(() => {
      if (!polishMenuOpen && !rewriting && !isPolishHovered()) {
        clearGeneratedHint()
      }
    }, delayMs)
  }

  function clearGeneratedHint(shouldPlace = true): void {
    window.clearTimeout(generatedHintTimer)
    generatedHintTimer = 0
    generatedHintActive = false
    if (shouldPlace) place()
  }

  function scheduleUndoExpiry(delayMs = UNDO_MS): void {
    window.clearTimeout(undoTimer)
    undoTimer = window.setTimeout(() => {
      if (!polishMenuOpen && !rewriting && !isPolishHovered()) {
        clearUndo()
      }
    }, delayMs)
  }

  function armUndo(state: UndoState): void {
    lastUndo = state
    place()
    scheduleUndoExpiry(UNDO_MS)
  }

  function clearUndo(): void {
    window.clearTimeout(undoTimer)
    undoTimer = 0
    lastUndo = null
    place()
  }

  function performUndo(): void {
    const state = lastUndo
    if (!state || !state.field.isConnected) {
      clearUndo()
      return
    }
    clearUndo()
    rewriting = true
    let restored: PolishTarget | null = null
    try {
      restored = replaceTarget(state.target, state.originalText)
    } finally {
      rewriting = false
    }
    if (restored) {
      lastGenerated = restored
      if (!isTextControl(state.field)) savedRange = captureRange(state.field)
      armGeneratedHint(POST_DICTATION_COLLAPSE_MS)
      flashReplacedTarget(restored)
    }
    place()
    if (mode === "open") armCollapse(POST_DICTATION_COLLAPSE_MS)
  }

  async function begin(): Promise<void> {
    if (busy || !field) return
    clearUndo()
    clearGeneratedHint(false)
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
    let generated: PolishTarget | null = null
    if (result.ok && result.text && target?.isConnected) {
      try {
        generated = write(target, result.text, targetRange)
        if (!isTextControl(target)) savedRange = captureRange(target)
      } catch (error) {
        console.warn(`SayEase: writing the text failed: ${error instanceof Error ? error.message : error}`)
      }
    }
    if (generated) {
      lastGenerated = generated
      armGeneratedHint(POST_DICTATION_COLLAPSE_MS)
    }
    if (target && focusedField() === target) {
      setMode("open")
      armCollapse(generated ? POST_DICTATION_COLLAPSE_MS : COLLAPSE_MS)
    } else {
      field = null
      savedRange = null
      lastGenerated = null
      clearGeneratedHint(false)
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

  function armCollapse(delayMs = COLLAPSE_MS): void {
    window.clearTimeout(collapseTimer)
    collapseTimer = window.setTimeout(() => {
      if (!dragging && mode === "open" && !polishMenuOpen && !rewriting && !isClusterHovered()) setMode("dot")
    }, delayMs)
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
    if ((mode === "recording" || mode === "transcribing" || rewriting) && next !== field) return
    if (next !== field) {
      closePolishMenu()
      clearUndo()
      clearGeneratedHint(false)
      savedRange = null
      lastGenerated = null
    }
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

function write(field: Field, transcript: string, savedRange: Range | null): PolishTarget | null {
  if (isTextControl(field)) {
    return writeTextControl(field, transcript)
  }
  return writeContentEditable(field, transcript, savedRange)
}

function writeTextControl(field: TextControl, transcript: string): PolishTarget | null {
  const selectable = field.selectionStart !== null
  const start = field.selectionStart ?? field.value.length
  const end = field.selectionEnd ?? start
  const inserted = dictateInsert(field.value, start, end, transcript)
  if (!inserted) return null
  const caret = Math.max(start, end)
  const leading = inserted.text.length - inserted.text.trimStart().length
  const coreText = inserted.text.trim()
  field.focus()
  if (selectable) {
    field.setSelectionRange(caret, caret)
    if (document.execCommand("insertText", false, inserted.text)) {
      return coreText ? { kind: "text", field, start: caret + leading, end: caret + leading + coreText.length, text: coreText } : null
    }
  }
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, inserted.value)
  if (selectable) field.setSelectionRange(inserted.caret, inserted.caret)
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: inserted.text }))
  return coreText ? { kind: "text", field, start: caret + leading, end: caret + leading + coreText.length, text: coreText } : null
}

function writeContentEditable(field: HTMLElement, transcript: string, savedRange: Range | null): PolishTarget | null {
  field.focus()
  const selection = getSelectionFor(field)
  if (!selection) return null

  const range = restoreRange(field, selection, savedRange)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)

  const before = textBeforeCaret(field, range)
  const text = dictateText(before, transcript)
  if (!text) return null
  const coreText = text.trim()

  const beforeSnapshot = field.textContent ?? ""

  if (document.execCommand("insertText", false, text) && (field.textContent ?? "") !== beforeSnapshot) {
    return editableTargetFromEnd(field, coreText)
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
    if ((field.textContent ?? "") !== beforeSnapshot) return editableTargetFromEnd(field, coreText)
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
  return editableTargetFromEnd(field, coreText)
}

function validateTarget(target: PolishTarget): PolishTarget | null {
  if (!target.field.isConnected) return null
  if (target.kind === "text") {
    const current = target.field.value.slice(target.start, target.end)
    if (current === target.text && current.trim().length >= 2) return { ...target }
    return null
  }
  const range = target.range
  if (!range.startContainer.isConnected || !range.endContainer.isConnected) return null
  if (!target.field.contains(range.startContainer) || !target.field.contains(range.endContainer)) return null
  const current = range.toString()
  if (current.trim().length < 2) return null
  return { kind: "editable", field: target.field, range: range.cloneRange(), text: current }
}

function manualSelectionTarget(field: Field): PolishTarget | null {
  if (isTextControl(field)) {
    const start = field.selectionStart
    const end = field.selectionEnd
    if (start === null || end === null || end <= start) return null
    const selected = field.value.slice(start, end)
    if (selected.trim().length < 2) return null
    return { kind: "text", field, start, end, text: selected }
  }
  const range = captureRange(field)
  if (!range || range.collapsed) return null
  const selected = range.toString()
  if (selected.trim().length < 2) return null
  return { kind: "editable", field, range, text: selected }
}

function resolvePolishTarget(field: Field, lastGenerated: PolishTarget | null): PolishTarget | null {
  const manual = manualSelectionTarget(field)
  if (manual) return manual
  if (lastGenerated && lastGenerated.field === field) {
    if (lastGenerated.kind === "text" && isTextControl(field)) {
      const current = field.value.slice(lastGenerated.start, lastGenerated.end)
      if (current === lastGenerated.text && current.trim().length >= 2) {
        return { ...lastGenerated }
      }
    } else if (lastGenerated.kind === "editable" && !isTextControl(field)) {
      const range = lastGenerated.range
      if (range.startContainer.isConnected && range.endContainer.isConnected && field.contains(range.startContainer) && field.contains(range.endContainer)) {
        const current = range.toString()
        if (current.trim().length >= 2) {
          return { kind: "editable", field, range: range.cloneRange(), text: current }
        }
      }
    }
  }
  if (isTextControl(field)) {
    const value = field.value
    if (value.trim().length < 2) return null
    return { kind: "text", field, start: 0, end: value.length, text: value }
  }
  const fullText = (field.textContent ?? "").trim()
  if (fullText.length < 2) return null
  const range = document.createRange()
  range.selectNodeContents(field)
  return { kind: "editable", field, range, text: range.toString() }
}

function selectPolishTarget(target: PolishTarget): void {
  target.field.focus()
  if (target.kind === "text") {
    if (target.field.selectionStart !== null) {
      target.field.setSelectionRange(target.start, target.end)
    }
    return
  }
  const selection = getSelectionFor(target.field)
  if (!selection) return
  selection.removeAllRanges()
  selection.addRange(target.range.cloneRange())
}

function readTargetText(target: PolishTarget): string {
  if (target.kind === "text") {
    return target.field.value.slice(target.start, target.end) || target.text
  }
  if (target.range.startContainer.isConnected && target.range.endContainer.isConnected) {
    return target.range.toString() || target.text
  }
  return target.text
}

function replaceTarget(target: PolishTarget, replacement: string): PolishTarget | null {
  const next = replacement.trim()
  if (!next) return null
  if (next === readTargetText(target).trim()) return target
  if (target.kind === "text") {
    const field = target.field
    const replaced = replaceTextControl(field.value, target.start, target.end, next)
    if (!replaced) return null
    field.focus()
    if (field.selectionStart !== null) {
      field.setSelectionRange(target.start, target.end)
      if (document.execCommand("insertText", false, replaced.text)) {
        return { kind: "text", field, start: replaced.start, end: replaced.end, text: replaced.text }
      }
    }
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, replaced.value)
    if (field.selectionStart !== null) field.setSelectionRange(replaced.end, replaced.end)
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: replaced.text }))
    return { kind: "text", field, start: replaced.start, end: replaced.end, text: replaced.text }
  }

  const field = target.field
  field.focus()
  const selection = getSelectionFor(field)
  if (!selection) return null
  const range = restoreRange(field, selection, target.range)
  selection.removeAllRanges()
  selection.addRange(range)
  const beforeSnapshot = field.textContent ?? ""

  if (document.execCommand("insertText", false, next) && (field.textContent ?? "") !== beforeSnapshot) {
    return editableTargetFromEnd(field, next)
  }

  try {
    const dt = new DataTransfer()
    dt.setData("text/plain", next)
    const paste = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    })
    field.dispatchEvent(paste)
    if ((field.textContent ?? "") !== beforeSnapshot) return editableTargetFromEnd(field, next)
  } catch {
    // Fall through to direct Range replacement
  }

  const liveRange = restoreRange(field, selection, range)
  liveRange.deleteContents()
  const fragment = document.createDocumentFragment()
  const lines = next.split(/\r?\n/)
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
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: next }))
  return editableTargetFromEnd(field, next)
}

function editableTargetFromEnd(field: HTMLElement, coreText: string): PolishTarget | null {
  if (!coreText) return null
  const endRange = captureRange(field)
  const range = endRange ? rangeForInsertedText(field, endRange, coreText) : null
  if (!range) return null
  return { kind: "editable", field, range, text: range.toString() || coreText }
}

function rangeForInsertedText(field: HTMLElement, endRange: Range, expected: string): Range | null {
  const nonWsCount = expected.replace(/\s+/g, "").length
  if (nonWsCount === 0) return null
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
  const segments: Array<{ node: Text; endOffset: number }> = []
  let node = walker.nextNode() as Text | null
  while (node) {
    const probe = document.createRange()
    probe.setStart(node, 0)
    probe.setEnd(node, 0)
    const cmpStart = probe.compareBoundaryPoints(Range.START_TO_END, endRange)
    if (cmpStart > 0) break
    let endOffset = node.data.length
    if (node === endRange.endContainer) {
      endOffset = endRange.endOffset
      segments.push({ node, endOffset })
      break
    }
    const probeEnd = document.createRange()
    probeEnd.setStart(node, node.data.length)
    probeEnd.setEnd(node, node.data.length)
    if (probeEnd.compareBoundaryPoints(Range.START_TO_END, endRange) <= 0) {
      segments.push({ node, endOffset })
    } else {
      segments.push({ node, endOffset })
      break
    }
    node = walker.nextNode() as Text | null
  }
  if (segments.length === 0) return null

  let endNode: Text | null = null
  let endOffset = 0
  let startNode: Text | null = null
  let startOffset = 0
  let remaining = nonWsCount

  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i]
    const data = seg.node.data
    for (let pos = seg.endOffset - 1; pos >= 0; pos--) {
      if (/\s/.test(data[pos])) continue
      if (!endNode) {
        endNode = seg.node
        endOffset = pos + 1
      }
      remaining--
      if (remaining === 0) {
        startNode = seg.node
        startOffset = pos
        break
      }
    }
    if (remaining === 0) break
  }
  if (!startNode || !endNode) return null
  const result = document.createRange()
  result.setStart(startNode, startOffset)
  result.setEnd(endNode, endOffset)
  return result
}

function renderEditableHighlight(container: HTMLElement, target: PolishTarget): void {
  container.replaceChildren()
  if (target.kind !== "editable") return
  if (!target.range.startContainer.isConnected || !target.range.endContainer.isConnected) return
  const fieldRect = target.field.getBoundingClientRect()
  const rects = Array.from(target.range.getClientRects())
  for (const rect of rects) {
    if (rect.width < 1 || rect.height < 1) continue
    const left = Math.max(rect.left, fieldRect.left)
    const top = Math.max(rect.top, fieldRect.top)
    const right = Math.min(rect.right, fieldRect.right)
    const bottom = Math.min(rect.bottom, fieldRect.bottom)
    if (right <= left || bottom <= top) continue
    const box = document.createElement("div")
    box.className = "hl-rect"
    box.style.left = `${left - 1}px`
    box.style.top = `${top}px`
    box.style.width = `${right - left + 2}px`
    box.style.height = `${bottom - top}px`
    container.append(box)
  }
}

function clearPolishHighlight(container: HTMLElement, field: Field | null): void {
  container.classList.remove("pulsing", "flash")
  container.replaceChildren()
  if (field) field.removeAttribute(POLISH_ATTR)
}

function ensureSelectionStyle(): void {
  if (document.getElementById(POLISH_SELECTION_STYLE_ID)) return
  const style = document.createElement("style")
  style.id = POLISH_SELECTION_STYLE_ID
  style.textContent = [
    `[${POLISH_ATTR}="1"]::selection, [${POLISH_ATTR}="1"] *::selection { background: rgba(20, 156, 154, 0.28) !important; color: inherit !important; }`,
    `[${POLISH_ATTR}="overlay"]::selection, [${POLISH_ATTR}="overlay"] *::selection { background: transparent !important; color: inherit !important; }`,
  ].join("\n")
  ;(document.head || document.documentElement).append(style)
}

type SelectionBounds = { left: number; top: number; right: number; bottom: number; endRight: number; endBottom: number }

function targetSelectionBox(target: PolishTarget): SelectionBounds | null {
  if (!target.field.isConnected) return null
  const fieldRect = target.field.getBoundingClientRect()
  if (fieldRect.width < 4 || fieldRect.height < 4) return null
  if (target.kind === "text") {
    return textControlSelectionBox(target.field, target.start, target.end, fieldRect)
  }
  if (!target.range.startContainer.isConnected || !target.range.endContainer.isConnected) return null
  const trimmed = trimRangeTrailingWhitespace(target.range)
  const rawRects = Array.from(trimmed.getClientRects()).filter((rect) => rect.width >= 0.5 && rect.height >= 0.5)
  const rects = rawRects.length > 0 ? rawRects : Array.from(target.range.getClientRects()).filter((rect) => rect.width >= 0.5 && rect.height >= 0.5)
  if (rects.length === 0) return null
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  let last: DOMRect | null = null
  for (const rect of rects) {
    const cLeft = Math.max(rect.left, fieldRect.left)
    const cTop = Math.max(rect.top, fieldRect.top)
    const cRight = Math.min(rect.right, fieldRect.right)
    const cBottom = Math.min(rect.bottom, fieldRect.bottom)
    if (cRight <= cLeft || cBottom <= cTop) continue
    left = Math.min(left, cLeft)
    top = Math.min(top, cTop)
    right = Math.max(right, cRight)
    bottom = Math.max(bottom, cBottom)
    last = rect
  }
  if (!last || !Number.isFinite(left)) return null
  return {
    left,
    top,
    right,
    bottom,
    endRight: Math.min(last.right, fieldRect.right),
    endBottom: Math.min(last.bottom, fieldRect.bottom),
  }
}

function trimRangeTrailingWhitespace(range: Range): Range {
  const clone = range.cloneRange()
  if (clone.endContainer.nodeType === Node.TEXT_NODE) {
    const text = (clone.endContainer as Text).data
    let end = clone.endOffset
    while (end > 0 && /\s/.test(text[end - 1])) end--
    if (clone.endContainer !== clone.startContainer || end > clone.startOffset) {
      clone.setEnd(clone.endContainer, end)
    }
  }
  return clone
}

function textControlSelectionBox(field: TextControl, start: number, end: number, fieldRect: DOMRect): SelectionBounds | null {
  const value = field.value
  const safeStart = Math.max(0, Math.min(value.length, Math.min(start, end)))
  let safeEnd = Math.max(safeStart, Math.min(value.length, Math.max(start, end)))
  while (safeEnd > safeStart && /\s/.test(value[safeEnd - 1])) safeEnd--
  if (safeEnd <= safeStart) safeEnd = Math.max(safeStart + 1, Math.min(value.length, Math.max(start, end)))

  const style = getComputedStyle(field)
  const mirror = document.createElement("div")
  const props = [
    "boxSizing",
    "width",
    "height",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "borderTopWidth",
    "borderRightWidth",
    "borderBottomWidth",
    "borderLeftWidth",
    "fontFamily",
    "fontSize",
    "fontStyle",
    "fontVariant",
    "fontWeight",
    "letterSpacing",
    "lineHeight",
    "textAlign",
    "textIndent",
    "textTransform",
    "wordSpacing",
    "tabSize",
  ] as const
  mirror.style.position = "fixed"
  mirror.style.left = `${fieldRect.left}px`
  mirror.style.top = `${fieldRect.top}px`
  mirror.style.visibility = "hidden"
  mirror.style.pointerEvents = "none"
  mirror.style.overflow = "hidden"
  mirror.style.borderStyle = "solid"
  mirror.style.whiteSpace = field instanceof HTMLInputElement ? "pre" : "pre-wrap"
  mirror.style.wordWrap = field instanceof HTMLInputElement ? "normal" : "break-word"
  for (const prop of props) {
    mirror.style[prop] = style[prop]
  }

  const beforeNode = document.createTextNode(value.slice(0, safeStart))
  const span = document.createElement("span")
  span.textContent = value.slice(safeStart, safeEnd)
  const afterNode = document.createTextNode(value.slice(safeEnd) || "\u200b")
  mirror.append(beforeNode, span, afterNode)
  ;(document.body || document.documentElement).append(mirror)
  mirror.scrollLeft = field.scrollLeft
  mirror.scrollTop = field.scrollTop
  const rects = Array.from(span.getClientRects()).filter((rect) => rect.width >= 0.5 && rect.height >= 0.5)
  mirror.remove()

  if (rects.length === 0) return null
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  let last: DOMRect | null = null
  for (const rect of rects) {
    const cLeft = Math.max(rect.left, fieldRect.left)
    const cTop = Math.max(rect.top, fieldRect.top)
    const cRight = Math.min(rect.right, fieldRect.right)
    const cBottom = Math.min(rect.bottom, fieldRect.bottom)
    if (cRight <= cLeft || cBottom <= cTop) continue
    left = Math.min(left, cLeft)
    top = Math.min(top, cTop)
    right = Math.max(right, cRight)
    bottom = Math.max(bottom, cBottom)
    last = rect
  }
  if (!last || !Number.isFinite(left)) return null
  return {
    left,
    top,
    right,
    bottom,
    endRight: Math.min(last.right, fieldRect.right),
    endBottom: Math.min(last.bottom, fieldRect.bottom),
  }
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
  polish: HTMLButtonElement
  undo: HTMLButtonElement
  menu: HTMLElement
  menuDict: HTMLButtonElement
  menuDictBadge: HTMLSpanElement
  menuDictSub: HTMLSpanElement
  menuNote: HTMLElement
  highlights: HTMLElement
  cluster: HTMLElement
} {
  const style = document.createElement("style")
  style.textContent = WIDGET_CSS
  const highlights = document.createElement("div")
  highlights.id = "highlights"
  const dot = control("dot", "Voice input")
  const cluster = document.createElement("div")
  cluster.id = "cluster"
  const gear = control("gear", "Settings")
  gear.append(icon("0 0 24 24", "15", gearPath()))
  const close = control("close", "Close")
  close.append(icon("0 0 24 24", "10", closePath()))
  const mic = control("mic", "Start recording")
  const wave = document.createElement("span")
  wave.className = "wave"
  wave.setAttribute("aria-hidden", "true")
  for (let i = 0; i < 7; i++) wave.append(document.createElement("i"))
  const spin = document.createElement("span")
  spin.className = "spin"
  mic.append(icon("0 0 24 24", "18", micParts()), wave, spin)

  const polish = control("polish", "Polish text")
  const polishSpin = document.createElement("span")
  polishSpin.className = "spin"
  polish.append(icon("0 0 24 24", "15", sparkleParts()), polishSpin)

  const undo = control("undo", "Undo polish")
  undo.append(icon("0 0 24 24", "14", undoParts()))

  const menu = document.createElement("div")
  menu.id = "polish-menu"
  menu.setAttribute("role", "menu")
  menu.setAttribute("aria-label", "Polish options")

  const options: Array<{ mode: RewriteMode; title: string; sub: string; iconParts: () => SVGElement[]; badge?: string }> = [
    { mode: "proofread", title: "Proofread", sub: "Fix typos & punctuation", iconParts: checkParts },
    { mode: "email", title: "Email", sub: "Polite, structured email", iconParts: mailParts },
    { mode: "shorter", title: "Shorter", sub: "Concise & direct", iconParts: cutParts },
  ]

  for (const opt of options) {
    const item = document.createElement("button")
    item.type = "button"
    item.className = opt.badge ? "menu-item placeholder" : "menu-item"
    item.setAttribute("role", "menuitem")
    item.dataset.mode = opt.mode
    item.tabIndex = -1

    const glyphWrap = document.createElement("span")
    glyphWrap.className = "menu-icon"
    glyphWrap.append(icon("0 0 24 24", "15", opt.iconParts()))

    const copy = document.createElement("span")
    copy.className = "menu-copy"
    const titleRow = document.createElement("span")
    titleRow.className = "menu-title"
    titleRow.textContent = opt.title
    if (opt.badge) {
      const badge = document.createElement("span")
      badge.className = "menu-badge"
      badge.textContent = opt.badge
      titleRow.append(badge)
    }
    const sub = document.createElement("span")
    sub.className = "menu-sub"
    sub.textContent = opt.sub
    copy.append(titleRow, sub)
    item.append(glyphWrap, copy)
    menu.append(item)
  }

  const menuDict = document.createElement("button")
  menuDict.id = "polish-dict"
  menuDict.type = "button"
  menuDict.className = "menu-item"
  menuDict.setAttribute("role", "menuitem")
  menuDict.tabIndex = -1
  const dictIcon = document.createElement("span")
  dictIcon.className = "menu-icon"
  dictIcon.append(icon("0 0 24 24", "15", bookmarkParts()))
  const dictCopy = document.createElement("span")
  dictCopy.className = "menu-copy"
  const dictTitle = document.createElement("span")
  dictTitle.className = "menu-title"
  dictTitle.textContent = "Remember"
  const menuDictBadge = document.createElement("span")
  menuDictBadge.className = "menu-badge"
  menuDictBadge.textContent = "Saved"
  menuDictBadge.hidden = true
  dictTitle.append(menuDictBadge)
  const menuDictSub = document.createElement("span")
  menuDictSub.className = "menu-sub"
  menuDictSub.textContent = "Select a word or short phrase"
  dictCopy.append(dictTitle, menuDictSub)
  menuDict.append(dictIcon, dictCopy)
  menu.append(menuDict)

  const menuNote = document.createElement("div")
  menuNote.id = "polish-note"
  menuNote.hidden = true
  menu.append(menuNote)

  cluster.append(gear, mic, close)
  shadow.append(style, highlights, dot, cluster, polish, undo, menu)
  return { dot, gear, close, mic, polish, undo, menu, menuDict, menuDictBadge, menuDictSub, menuNote, highlights, cluster }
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

function sparkleParts(): SVGElement[] {
  return [
    svg("path", { fill: "currentColor", d: "M12 2.5 14.3 9.7 21.5 12l-7.2 2.3L12 21.5l-2.3-7.2L2.5 12l7.2-2.3L12 2.5z" }),
  ]
}

function undoParts(): SVGElement[] {
  return [
    svg("path", { d: "M9 8H4v5", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }),
    svg("path", { d: "M4.5 12.5A7.5 7.5 0 1 1 7 18", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }),
  ]
}

function checkParts(): SVGElement[] {
  return [
    svg("path", { d: "M4.5 12.5 9.5 17.5 19.5 6.5", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" }),
  ]
}

function mailParts(): SVGElement[] {
  return [
    svg("rect", { x: "3", y: "5", width: "18", height: "14", rx: "2.5", fill: "none", stroke: "currentColor", "stroke-width": "1.9" }),
    svg("path", { d: "m4.5 7 7.5 5.5L19.5 7", fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round" }),
  ]
}

function cutParts(): SVGElement[] {
  return [
    svg("path", { d: "M5 7h14M5 12h10M5 17h7", fill: "none", stroke: "currentColor", "stroke-width": "2.1", "stroke-linecap": "round" }),
  ]
}

function bookmarkParts(): SVGElement[] {
  return [
    svg("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linejoin": "round", d: "M6.5 4.5h11a1 1 0 0 1 1 1v14.5L12 16l-6.5 4V5.5a1 1 0 0 1 1-1z" }),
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
  #polish,
  #undo {
    color: #149c9a;
    border: 1px solid rgba(20, 156, 154, 0.24);
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
    transition:
      opacity 0.2s ease,
      transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1),
      background 0.18s ease,
      border-color 0.18s ease,
      box-shadow 0.22s ease;
  }
  #polish.ready,
  #undo.ready {
    pointer-events: auto;
    opacity: 1;
    transform: scale(1);
  }
  #polish svg {
    transition: opacity 0.15s ease;
  }
  #polish.ready:hover {
    background: #e6f8f8;
    border-color: rgba(20, 156, 154, 0.55);
    transform: scale(1.16);
    box-shadow: 0 0 0 4px rgba(20, 156, 154, 0.22), 0 4px 12px rgba(20, 156, 154, 0.3);
  }
  #polish.ready:not(.active):not(.busy):hover svg {
    animation: spin 2.8s linear infinite;
  }
  #polish.ready:active {
    transform: scale(1.04);
  }
  #polish.ready.active {
    background: #e6f8f8;
    border-color: #149c9a;
    transform: scale(1.1);
    box-shadow: 0 0 0 3px rgba(20, 156, 154, 0.28), 0 3px 10px rgba(20, 156, 154, 0.24);
  }
  #polish.ready.active svg {
    animation: none;
    transform: none;
  }
  #polish > * { grid-area: 1 / 1; }
  #polish .spin {
    width: 18px;
    height: 18px;
    box-sizing: border-box;
    border: 2px solid rgba(20, 156, 154, 0.25);
    border-top-color: #149c9a;
    border-radius: 50%;
    opacity: 0;
  }
  #polish.busy { cursor: default; }
  #polish.busy svg { opacity: 0; }
  #polish.busy .spin {
    opacity: 1;
    animation: spin 0.85s linear infinite;
  }
  #undo.ready:hover {
    background: #e6f8f8;
    border-color: rgba(20, 156, 154, 0.55);
    transform: scale(1.14);
    box-shadow: 0 0 0 3px rgba(20, 156, 154, 0.2), 0 3px 10px rgba(20, 156, 154, 0.25);
  }
  #undo.ready:active {
    transform: scale(1.02);
  }
  #highlights {
    position: fixed;
    inset: 0;
    pointer-events: none;
  }
  #highlights .hl-rect {
    position: fixed;
    border-radius: 4px;
    background: rgba(20, 156, 154, 0.24);
    box-shadow: 0 0 0 1px rgba(20, 156, 154, 0.36);
    pointer-events: none;
    transition: opacity 0.25s ease;
  }
  #highlights.pulsing .hl-rect {
    animation: hl-pulse 1.1s ease-in-out infinite;
  }
  #highlights.flash .hl-rect {
    background: rgba(20, 156, 154, 0.32);
    animation: hl-fade 0.9s ease-out forwards;
  }
  #polish-menu {
    position: fixed;
    width: 224px;
    padding: 6px;
    border-radius: 14px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    pointer-events: none;
    opacity: 0;
    transform: translateY(-4px) scale(0.96);
    transition: opacity 0.16s ease, transform 0.16s ease;
    box-sizing: border-box;
  }
  #polish-menu.show {
    pointer-events: auto;
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  #polish-menu .menu-item {
    position: static;
    width: 100%;
    height: auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 10px;
    background: transparent;
    color: #0f172a;
    box-shadow: none;
    text-align: left;
    opacity: 1;
    transform: none;
    pointer-events: auto;
    transition: background 0.12s ease;
  }
  #polish-menu .menu-item:hover {
    background: rgba(20, 156, 154, 0.1);
  }
  #polish-menu .menu-item.placeholder {
    color: #64748b;
  }
  #polish-menu .menu-item.placeholder:hover {
    background: #f8fafc;
  }
  #polish-menu .menu-icon {
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    background: rgba(20, 156, 154, 0.12);
    color: #149c9a;
  }
  #polish-menu .menu-item.placeholder .menu-icon {
    background: #f1f5f9;
    color: #94a3b8;
  }
  #polish-menu .menu-copy {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  #polish-menu .menu-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.25;
  }
  #polish-menu .menu-sub {
    font-size: 11.5px;
    color: #64748b;
    line-height: 1.3;
    margin-top: 1px;
  }
  #polish-menu .menu-badge {
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(20, 156, 154, 0.12);
    color: #0f766e;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.2px;
  }
  #polish-dict:disabled {
    cursor: default;
  }
  #polish-dict:disabled:hover {
    background: transparent;
  }
  #polish-dict.saved .menu-icon {
    background: #149c9a;
    color: #ffffff;
  }
  #polish-dict.unsaved .menu-badge {
    background: #f1f5f9;
    color: #64748b;
  }
  #polish-dict .menu-badge[hidden] {
    display: none;
  }
  #polish-note {
    margin: 4px 6px 2px;
    padding: 6px 8px;
    border-radius: 8px;
    background: rgba(20, 156, 154, 0.08);
    color: #0f766e;
    font-size: 11.5px;
    line-height: 1.35;
  }
  #polish-note.error {
    background: #fef2f2;
    color: #b91c1c;
  }
  #polish-note[hidden] {
    display: none;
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
  #mic {
    transition: opacity 0.3s ease, transform 0.3s ease, background 0.2s ease, box-shadow 0.2s ease;
  }
  #mic .glyph { transition: opacity 0.2s linear; }
  #mic .wave {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2.2px;
    height: 20px;
    opacity: 0;
    transform: scale(0.6);
    transition: opacity 0.22s ease, transform 0.22s ease;
  }
  #mic .wave i {
    display: block;
    width: 2.4px;
    height: 16px;
    border-radius: 999px;
    background: linear-gradient(180deg, #149c9a 0%, #22c55e 100%);
    transform-origin: center;
    transform: scaleY(0.28);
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
  #mic.recording {
    background: #fff;
    box-shadow: 0 0 0 2px rgba(20, 156, 154, 0.28), 0 2px 10px rgba(15, 23, 42, 0.22);
  }
  #mic.recording .glyph { opacity: 0; }
  #mic.recording .wave {
    opacity: 1;
    transform: scale(1);
  }
  #mic.recording .wave i {
    animation: wave-bar 0.85s ease-in-out infinite;
  }
  #mic.recording .wave i:nth-child(1) { animation-duration: 0.78s; animation-delay: -0.10s; --wave-max: 0.55; }
  #mic.recording .wave i:nth-child(2) { animation-duration: 0.68s; animation-delay: -0.35s; --wave-max: 0.85; }
  #mic.recording .wave i:nth-child(3) { animation-duration: 0.74s; animation-delay: -0.55s; --wave-max: 0.72; }
  #mic.recording .wave i:nth-child(4) { animation-duration: 0.62s; animation-delay: -0.20s; --wave-max: 1.00; }
  #mic.recording .wave i:nth-child(5) { animation-duration: 0.76s; animation-delay: -0.45s; --wave-max: 0.78; }
  #mic.recording .wave i:nth-child(6) { animation-duration: 0.66s; animation-delay: -0.15s; --wave-max: 0.88; }
  #mic.recording .wave i:nth-child(7) { animation-duration: 0.82s; animation-delay: -0.60s; --wave-max: 0.50; }
  #mic.transcribing { cursor: default; }
  #mic.transcribing .spin {
    opacity: 1;
    animation: spin 0.9s linear infinite;
  }
  @keyframes dot-breathe {
    0%, 100% { box-shadow: 0 0 0 0 rgba(62, 230, 128, 0.2); }
    50% { box-shadow: 0 0 3.5px 3.5px rgba(62, 230, 128, 0.95); }
  }
  @keyframes wave-bar {
    0%, 100% { transform: scaleY(0.24); opacity: 0.72; }
    50% { transform: scaleY(var(--wave-max, 0.9)); opacity: 1; }
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  @keyframes hl-pulse {
    0%, 100% { opacity: 0.95; }
    50% { opacity: 0.45; }
  }
  @keyframes hl-fade {
    0% { opacity: 1; }
    100% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    #dot.show { animation: none; box-shadow: 0 0 3.5px 2px rgba(62, 230, 128, 0.8); }
    #mic.recording .wave i { animation: none; transform: scaleY(var(--wave-max, 0.7)); opacity: 0.95; }
    #mic.transcribing .spin { animation: none; }
    #polish.busy .spin { animation: none; }
    #polish.ready:hover svg { animation: none; }
    #highlights.pulsing .hl-rect { animation: none; }
  }
`

if (document.documentElement) install()
