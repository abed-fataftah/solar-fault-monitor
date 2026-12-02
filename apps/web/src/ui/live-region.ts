// The one polite live region lives in AppShell from the first render
// (spec 0004, AC-7). `announce` writes into it; nothing else does.

export const LIVE_REGION_ID = 'solar-live-region'

/** Reads `text` out politely once. Clearing first lets the same text repeat. */
export const announce = (text: string): void => {
  const region = document.getElementById(LIVE_REGION_ID)
  if (region === null) return
  region.textContent = ''
  window.requestAnimationFrame(() => {
    region.textContent = text
  })
}
