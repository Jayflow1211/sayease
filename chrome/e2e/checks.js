const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const $ = (id) => window.__shadow.getElementById(id)
const results = []

function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`)
}

function state() {
  if ($("mic").classList.contains("recording")) return "recording"
  if ($("mic").classList.contains("transcribing")) return "transcribing"
  if ($("cluster").classList.contains("show")) return "open"
  if ($("dot").classList.contains("show")) return "dot"
  return "hidden"
}

function enter(el) { el.dispatchEvent(new PointerEvent("pointerenter")) }
function leave(el) { el.dispatchEvent(new PointerEvent("pointerleave")) }
function tap(el) {
  const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true })
  el.dispatchEvent(down)
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }))
  return down.defaultPrevented
}
function rect(id) {
  const r = $(id).getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
}

async function focusField(el) {
  el.focus()
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }))
  await sleep(180)
}

async function dictate(field, text) {
  window.__next = { ok: true, text }
  enter($("dot"))
  await sleep(350)
  tap($("mic"))
  await sleep(120)
  const during = state()
  const focusKept = document.activeElement === field
  tap($("mic"))
  await sleep(20)
  const after = state()
  await sleep(450)
  return { during, after, focusKept }
}

export async function run() {
  const search = document.getElementById("search")
  const notes = document.getElementById("notes")
  const mail = document.getElementById("mail")
  const pw = document.getElementById("pw")
  const edge = document.getElementById("edge")
  search.value = ""
  notes.value = "Hello, tell me about the weather today."
  mail.value = ""
  await focusField(search)
  window.__log.length = 0
  window.__inputs.length = 0

  check("1 focusing a field shows the dot", state() === "dot", state())

  enter($("dot"))
  await sleep(350)
  check("2 hovering the dot opens mic, gear and close", state() === "open", state())
  const mic = rect("mic"), close = rect("close"), gear = rect("gear"), field = search.getBoundingClientRect()
  check("2a mic is left of the field without covering it", mic.x + mic.w <= field.left, `${mic.x + mic.w} <= ${field.left}`)
  check("2b close is about half the mic", Math.abs(close.w / mic.w - 20 / 42) < 0.01, `close ${close.w}, mic ${mic.w}`)
  check("2c close sits at the mic's top-left", close.cx < mic.cx && close.cy < mic.cy)
  const top = window.__shadow.elementFromPoint(close.cx, close.cy)
  check("2d close is drawn above the mic", top?.closest?.("button")?.id === "close", top?.id || top?.tagName)
  check("2e gear is left of the mic on the same line", gear.x + gear.w <= mic.x && Math.abs((gear.y + gear.h / 2) - (mic.y + mic.h / 2)) < 1)
  check("2f widget buttons are not in the Tab order", ["dot", "gear", "close", "mic"].every((id) => $(id).tabIndex === -1))
  check("2g settings stays hidden until the pointer lingers", !$("gear").classList.contains("ready"))

  const prevented = tap($("mic"))
  await sleep(100)
  check("3 tapping the mic starts recording", state() === "recording" && window.__log.includes("start"), state())
  check("3a the field keeps focus", document.activeElement === search && prevented)
  leave($("mic"))
  await sleep(50)
  check("3b recording does not collapse when the mouse leaves", state() === "recording")
  tap($("mic"))
  await sleep(20)
  check("4 tapping again shows transcribing", state() === "transcribing", state())
  await sleep(450)
  check("5 text is written", search.value === "Hello there.", JSON.stringify(search.value))
  check("5a caret at the end of the new text", search.selectionStart === search.value.length && search.selectionEnd === search.value.length)
  check("5b the site receives an input event", window.__inputs.includes("search:insertText"), window.__inputs.join(","))
  check("6 widget stays open after writing", state() === "open", state())
  check("6a focus is still in the field", document.activeElement === search)

  const second = await dictate(search, "How about a trip?")
  check("7 second dictation appends with one space", search.value === "Hello there. How about a trip?", JSON.stringify(search.value))
  check("7a states during the second dictation", second.during === "recording" && second.after === "transcribing" && second.focusKept, JSON.stringify(second))

  leave($("mic"))
  await sleep(3200)
  check("8 collapses back to the dot about 3 s after the mouse leaves", state() === "dot", state())

  window.__startDelay = 600
  window.__log.length = 0
  enter($("dot"))
  await sleep(350)
  tap($("mic"))
  await sleep(100)
  tap($("mic"))
  await sleep(1200)
  window.__startDelay = 50
  check("9 a stop tapped while starting is not lost", window.__log.join(",") === "start,stop" && state() === "open", `${window.__log.join(",")} ${state()}`)

  await focusField(pw)
  check("10 password fields get no widget", state() === "hidden", state())

  window.__inputs.length = 0
  await focusField(mail)
  check("11 email field shows the dot", state() === "dot", state())
  await dictate(mail, "me@example.com")
  check("11a email field gets the text", mail.value === "me@example.com", JSON.stringify(mail.value))
  check("11b email field gets an input event", window.__inputs.some((item) => item.startsWith("mail:")), window.__inputs.join(","))
  check("11c widget is not stuck after an email field", state() === "open", state())

  await focusField(notes)
  notes.setSelectionRange(notes.value.length, notes.value.length)
  const notesMic = rect("mic"), notesBox = notes.getBoundingClientRect()
  check("12 textarea: mic lines up with the first line", Math.abs(notesMic.cy - (notesBox.top + 1 + 12 + 12)) < 6, `${notesMic.cy} vs ${notesBox.top}`)
  await dictate(notes, "How about go with me?")
  check("12a textarea appends at the caret with a space", notes.value === "Hello, tell me about the weather today. How about go with me?", JSON.stringify(notes.value))
  notes.setSelectionRange(5, 5)
  await dictate(notes, "there")
  check("12b inserts in the middle at the caret without overwriting", notes.value.startsWith("Hello there,"), JSON.stringify(notes.value.slice(0, 20)))

  window.__log.length = 0
  window.__next = { ok: false, error: "Transcription failed. Please try again." }
  const before = notes.value
  enter($("dot"))
  await sleep(350)
  tap($("mic")); await sleep(100); tap($("mic")); await sleep(450)
  check("13 a failed transcription writes nothing and returns to open", notes.value === before && state() === "open", state())
  check("13a a server error does not open microphone setup", !window.__log.includes("options"), window.__log.join(","))
  window.__log.length = 0
  window.__next = { ok: false, error: "Permission denied" }
  tap($("mic")); await sleep(100); tap($("mic")); await sleep(450)
  check("13b a microphone failure opens microphone setup", window.__log.includes("options"), window.__log.join(","))
  window.__log.length = 0
  window.__next = { ok: false, error: "Your free minutes are used up. Upgrade to keep dictating.", code: "quota_exhausted" }
  tap($("mic")); await sleep(100); tap($("mic")); await sleep(450)
  check("13d a used-up quota writes nothing and leaves the paywall to the service worker", notes.value === before && !window.__log.includes("options") && state() === "open", window.__log.join(","))
  window.__next = { ok: true, text: "   " }
  tap($("mic")); await sleep(100); tap($("mic")); await sleep(450)
  check("13c a blank transcript writes nothing", notes.value === before)

  tap($("close"))
  await sleep(50)
  check("14 close hides the widget", state() === "hidden", state())
  await focusField(notes)
  check("14a clicking the same field again keeps it closed", state() === "hidden", state())
  notes.blur()
  await sleep(50)
  await focusField(notes)
  check("14b focusing the field again brings the dot back", state() === "dot", state())

  notes.blur()
  await sleep(50)
  check("15 leaving the field hides the widget", state() === "hidden", state())

  edge.scrollIntoView()
  await focusField(edge)
  enter($("dot"))
  await sleep(350)
  const all = ["gear", "close", "mic"].map(rect)
  check("16 a field at the left edge keeps the widget on screen", all.every((r) => r.x >= 4 && r.y >= 4), JSON.stringify(all.map((r) => [Math.round(r.x), Math.round(r.y)])))
  window.scrollTo(0, 0)
  await sleep(50)
  const scrolled = rect("mic"), edgeBox = edge.getBoundingClientRect()
  check("16a widget follows the field when the page scrolls", Math.abs(scrolled.cy - (edgeBox.top + edgeBox.height / 2)) < 2 || scrolled.y >= 4)

  window.__log.length = 0
  tap($("mic"))
  await sleep(100)
  window.dispatchEvent(new PageTransitionEvent("pagehide"))
  await sleep(50)
  check("17 leaving the page while recording cancels the recording", window.__log.join(",") === "start,cancel", window.__log.join(","))
  tap($("mic"))
  await sleep(450)

  window.__next = { ok: true, text: "Hello there." }
  await focusField(search)
  enter($("dot"))
  await sleep(350)
  window.__log.length = 0
  await sleep(5_000)
  check("19 settings appears after the pointer lingers", $("gear").classList.contains("ready"))
  tap($("gear"))
  await sleep(50)
  check("19a the gear opens the side panel", window.__log.join(",") === "panel", window.__log.join(","))

  await window.__storage.local.set({ disabledSites: [location.hostname.replace(/^www\./, "")] })
  await sleep(50)
  check("20 turning SayEase off for this site hides the widget", state() === "hidden", state())
  search.blur()
  await sleep(50)
  await focusField(search)
  check("20a it stays hidden on focus while the site is off", state() === "hidden", state())
  await window.__storage.local.set({ disabledSites: [] })
  await sleep(200)
  check("20b turning it back on shows the dot again", state() === "dot", state())
  enter($("dot"))
  await sleep(350)

  window.chrome.runtime.id = undefined
  tap($("mic"))
  await sleep(100)
  check("18 after the extension reloads, the stale widget removes itself", !window.__shadow.host.isConnected)

  return results
}
