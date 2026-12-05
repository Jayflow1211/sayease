import assert from "node:assert/strict"
import test from "node:test"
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
} from "./field.js"

test("places the mic against the field and the dot on the mic center", () => {
  const spots = widgetSpots({ left: 102, firstLineCenter: 63 })
  assert.equal(spots.mic.size, 42)
  assert.equal(spots.mic.x, 52)
  assert.equal(spots.mic.y, 42)
  assert.equal(spots.gear.size, 28)
  assert.equal(spots.gear.x, 18)
  assert.equal(spots.gear.y, 49)
  assert.equal(spots.close.size, 20)
  assert.equal(spots.close.x, 44)
  assert.equal(spots.close.y, 34)
  assert.equal(spots.dot.size, 14)
  assert.equal(spots.dot.x + spots.dot.size / 2, spots.mic.x + spots.mic.size / 2)
  assert.equal(spots.dot.y + spots.dot.size / 2, 63)
})

test("puts the close button over the mic's top-left edge without touching the gear", () => {
  const { mic, close, gear } = widgetSpots({ left: 300, firstLineCenter: 200 })
  const center = (spot: { x: number; y: number; size: number }) => [spot.x + spot.size / 2, spot.y + spot.size / 2]
  const [micX, micY] = center(mic)
  const [closeX, closeY] = center(close)
  const [gearX, gearY] = center(gear)
  assert.ok(closeX < micX && closeY < micY)
  assert.ok(Math.hypot(micX - closeX, micY - closeY) < mic.size / 2 + close.size / 2)
  assert.ok(Math.hypot(gearX - closeX, gearY - closeY) > gear.size / 2 + close.size / 2)
})

test("shifts the whole cluster onto the screen when the field is at the left edge", () => {
  const spots = widgetSpots({ left: 10, firstLineCenter: 20 })
  assert.ok(spots.close.x >= 4)
  assert.ok(spots.gear.y >= 4)
  assert.equal(spots.dot.x + spots.dot.size / 2, spots.mic.x + spots.mic.size / 2)
})

test("clamps the cluster inside the right and bottom viewport edges when dragged", () => {
  const spots = widgetSpots({ left: 900, firstLineCenter: 700 }, { width: 800, height: 600 })
  assert.ok(spots.mic.x + spots.mic.size <= 796)
  assert.ok(spots.mic.y + spots.mic.size <= 596)
  assert.equal(spots.dot.x + spots.dot.size / 2, spots.mic.x + spots.mic.size / 2)
})

test("puts the gear left of the mic when that side has room", () => {
  const spots = widgetSpots({ left: 300, firstLineCenter: 200 })
  assert.equal(spots.mic.x, 250)
  assert.equal(spots.mic.x - (spots.gear.x + spots.gear.size), 6)
  assert.equal(spots.gear.y + spots.gear.size / 2, spots.mic.y + spots.mic.size / 2)
})

test("keeps the dot on the first line when the field is near the top", () => {
  const center = 30
  const spots = widgetSpots({ left: 200, firstLineCenter: center })
  assert.ok(Math.abs(spots.dot.y + spots.dot.size / 2 - center) <= 4)
  assert.equal(spots.dot.y + spots.dot.size / 2, spots.mic.y + spots.mic.size / 2)
  assert.equal(spots.mic.x - (spots.gear.x + spots.gear.size), 6)
})

test("uses the visible box around an input and stops at a large parent", () => {
  const input = { left: 140, top: 40, right: 640, bottom: 76, width: 500, height: 36 }
  const pill = { left: 82, top: 36, right: 720, bottom: 132, width: 638, height: 96 }
  const page = { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }
  const wrapped = outerFieldEdge(input, pill, true)
  assert.equal(wrapped.stop, false)
  assert.equal(wrapped.box.left, 82)
  const stopped = outerFieldEdge(wrapped.box, page, true)
  assert.equal(stopped.stop, true)
  assert.equal(stopped.box.left, 82)
})

test("does not use a toolbar that is only a little taller than the input", () => {
  const input = { left: 420, top: 18, right: 860, bottom: 54, width: 440, height: 36 }
  const bar = { left: 12, top: 8, right: 1100, bottom: 64, width: 1088, height: 56 }
  const step = outerFieldEdge(input, bar, true)
  assert.equal(step.stop, true)
  assert.equal(step.box.left, 420)
})

test("aligns a single-line field to its box center and a textarea to its first line", () => {
  assert.equal(firstLineCenter({ top: 36, height: 56 }, { singleLine: true, borderTop: 1, paddingTop: 8, lineHeight: 20 }), 64)
  assert.equal(firstLineCenter({ top: 100, height: 200 }, { singleLine: false, borderTop: 1, paddingTop: 8, lineHeight: 20 }), 119)
})

test("inserts at the caret and adds one space after existing text", () => {
  assert.deepEqual(dictateInsert("", 0, 0, "Hello"), { text: "Hello", caret: 5, value: "Hello" })
  assert.deepEqual(dictateInsert("Hello, tell me about the weather today.", 39, 39, "How about go with me"), {
    text: " How about go with me",
    caret: 60,
    value: "Hello, tell me about the weather today. How about go with me",
  })
  assert.deepEqual(dictateInsert("Hello ", 6, 6, "there"), { text: "there", caret: 11, value: "Hello there" })
})

test("inserts after a selection without deleting it", () => {
  assert.deepEqual(dictateInsert("hello", 1, 4, "X"), { text: " X", caret: 6, value: "hell Xo" })
})

test("inserts nothing for a blank transcript", () => {
  assert.equal(dictateInsert("hello", 5, 5, "   "), null)
})

test("accepts text inputs and textareas, and skips the rest", () => {
  assert.equal(isDictationCandidate("input", "search", false, false), true)
  assert.equal(isDictationCandidate("input", "text", false, false), true)
  assert.equal(isDictationCandidate("textarea", "", false, false), true)
  assert.equal(isDictationCandidate("input", "password", false, false), false)
  assert.equal(isDictationCandidate("input", "search", true, false), false)
  assert.equal(isDictationCandidate("input", "search", false, true), false)
  assert.equal(isDictationCandidate("div", "text", false, false), false)
})

test("opens the microphone setup page only for microphone failures", () => {
  assert.equal(needsOptionsPage("Permission denied"), true)
  assert.equal(needsOptionsPage("Requested device not found: microphone"), true)
  assert.equal(needsOptionsPage("Your free minutes are used up. Upgrade to keep dictating."), false)
  assert.equal(needsOptionsPage("Transcription failed. Please try again."), false)
})

test("formats transcript spacing for contenteditable and CJK fields", () => {
  assert.equal(dictateText("", "Hello"), "Hello")
  assert.equal(dictateText("Hi Jordan,", "How are you?"), " How are you?")
  assert.equal(dictateText("Hi Jordan,", "(test)"), " (test)")
  assert.equal(dictateText("Hi Jordan,\n", "How are you?"), "How are you?")
  assert.equal(dictateText("Hi Jordan, ", "How are you?"), "How are you?")
  assert.equal(dictateText("你好，", "现在测试"), "现在测试")
  assert.equal(dictateText("第一段结束。", "第二段开始"), "第二段开始")
  assert.equal(dictateText("第一段结束", "第二段开始"), "第二段开始")
  assert.equal(dictateText("Hi", "   "), null)
})

test("accepts standard contenteditable hosts and skips excluded or readonly ones", () => {
  assert.equal(isContentEditableCandidate("div", "true", true, false, false), true)
  assert.equal(isContentEditableCandidate("div", "", true, false, false), true)
  assert.equal(isContentEditableCandidate("div", "plaintext-only", true, false, false), true)
  assert.equal(isContentEditableCandidate("div", "false", false, false, false), false)
  assert.equal(isContentEditableCandidate("div", "true", true, true, false), false)
  assert.equal(isContentEditableCandidate("div", "true", true, false, true), false)
  assert.equal(isContentEditableCandidate("body", "true", true, false, false), false)
})

test("places the polish button centered below the mic without overlapping gear or close", () => {
  const spots = widgetSpots({ left: 300, firstLineCenter: 200 }, { width: 1200, height: 800 })
  assert.equal(spots.polish.size, 28)
  assert.equal(spots.polish.x + spots.polish.size / 2, spots.mic.x + spots.mic.size / 2)
  assert.equal(spots.polish.y, spots.mic.y + spots.mic.size + 6)
  assert.equal(spots.undo.x, spots.polish.x)
  assert.equal(spots.undo.y, spots.polish.y + spots.polish.size + 6)

  const edge = widgetSpots({ left: 10, firstLineCenter: 80 }, { width: 800, height: 600 })
  assert.ok(edge.gear.y !== edge.polish.y || edge.gear.x !== edge.polish.x)
})

test("replaceTextControl swaps only the selected span and returns new offsets", () => {
  assert.deepEqual(replaceTextControl("Hi Alex, um lets meet tomorrow.", 9, 31, "Let's meet tomorrow."), {
    start: 9,
    end: 29,
    text: "Let's meet tomorrow.",
    value: "Hi Alex, Let's meet tomorrow.",
  })
  assert.equal(replaceTextControl("hello", 0, 5, "   "), null)
})

test("polishAnchorSpots places polish at selection end bottom-right and menu below without covering text", () => {
  const layout = polishAnchorSpots(
    { left: 200, top: 120, right: 620, bottom: 185, endRight: 430, endBottom: 185 },
    { width: 1280, height: 800 },
    { width: 224, height: 220 },
  )
  assert.equal(layout.polish.x, 434)
  assert.equal(layout.polish.y, 189)
  assert.ok(layout.menu.y >= layout.polish.y + layout.polish.size)
  assert.ok(layout.menu.y > 185)

  const nearBottom = polishAnchorSpots(
    { left: 200, top: 520, right: 620, bottom: 560, endRight: 430, endBottom: 560 },
    { width: 1280, height: 620 },
    { width: 224, height: 220 },
  )
  assert.ok(nearBottom.menu.y + 220 <= 520)
})

test("createRightAltTracker triggers on clean Right Alt solo tap and ignores combos or Left Alt", () => {
  let clock = 1_000
  const tracker = createRightAltTracker(1_200, () => clock)

  // Clean Right Alt solo tap
  assert.equal(tracker.onKeyDown({ code: "AltRight", altKey: true }), true)
  clock += 180
  assert.equal(tracker.onKeyUp({ code: "AltRight" }), true)

  // Left Alt must not trigger
  assert.equal(tracker.onKeyDown({ code: "AltLeft", altKey: true }), false)
  assert.equal(tracker.onKeyUp({ code: "AltLeft" }), false)

  // Right Alt + another key (e.g. AltGr + Q) must not trigger
  assert.equal(tracker.onKeyDown({ code: "AltRight", altKey: true, ctrlKey: true, getModifierState: (m) => m === "AltGraph" }), true)
  assert.equal(tracker.onKeyDown({ code: "KeyQ", altKey: true, ctrlKey: true, getModifierState: (m) => m === "AltGraph" }), false)
  assert.equal(tracker.onKeyUp({ code: "AltRight" }), false)

  // Clean AltGr solo tap (Windows European keyboard) DOES trigger
  assert.equal(tracker.onKeyDown({ code: "ControlLeft", ctrlKey: true, getModifierState: (m) => m === "AltGraph" }), false)
  assert.equal(tracker.onKeyDown({ code: "AltRight", altKey: true, ctrlKey: true, getModifierState: (m) => m === "AltGraph" }), true)
  clock += 120
  assert.equal(tracker.onKeyUp({ code: "AltRight" }), true)

  // Holding longer than maxTapMs does not trigger
  assert.equal(tracker.onKeyDown({ code: "AltRight", altKey: true }), true)
  clock += 2_000
  assert.equal(tracker.onKeyUp({ code: "AltRight" }), false)

  // Reset cancels pending tap
  assert.equal(tracker.onKeyDown({ code: "AltRight", altKey: true }), true)
  tracker.reset()
  assert.equal(tracker.onKeyUp({ code: "AltRight" }), false)
})

test("dictionaryCandidate accepts short words/phrases and skips full sentences", () => {
  assert.equal(dictionaryCandidate("  SayEase, "), "SayEase")
  assert.equal(dictionaryCandidate("Cloudflare Workers"), "Cloudflare Workers")
  assert.equal(dictionaryCandidate("“飞书机器人”"), "飞书机器人")
  assert.equal(dictionaryCandidate("a"), null)
  assert.equal(dictionaryCandidate("this is a much longer sentence that should not appear"), null)
  assert.equal(dictionaryCandidate("line one\nline two"), null)
})
