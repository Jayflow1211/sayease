export {}

const mic = document.querySelector("#mic")
const micStatus = document.querySelector("#mic-status")
const welcome = document.querySelector("#welcome")
if (!(mic instanceof HTMLButtonElement) || !(micStatus instanceof HTMLElement) || !(welcome instanceof HTMLElement)) {
  throw new Error("Options page is missing the microphone controls")
}

if (new URLSearchParams(location.search).has("welcome")) welcome.hidden = false

mic.addEventListener("click", () => {
  mic.disabled = true
  micStatus.textContent = "Waiting for the browser prompt."
  void navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      stream.getTracks().forEach((track) => track.stop())
      micStatus.textContent = "Microphone allowed."
    })
    .catch((error: unknown) => {
      micStatus.textContent = error instanceof Error ? error.message : "Microphone blocked"
    })
    .finally(() => {
      mic.disabled = false
    })
})
