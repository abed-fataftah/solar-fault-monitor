import { CanvasTexture } from 'three'

const HALO_PIXELS = 128

/** The soft radial halo, drawn once in code (no image file): white, tinted per glow. */
export const makeHaloTexture = (): CanvasTexture => {
  const canvas = document.createElement('canvas')
  canvas.width = HALO_PIXELS
  canvas.height = HALO_PIXELS
  const context = canvas.getContext('2d')
  if (context !== null) {
    const half = HALO_PIXELS / 2
    const gradient = context.createRadialGradient(half, half, 0, half, half, half)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(0.4, 'rgba(255, 255, 255, 0.45)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, HALO_PIXELS, HALO_PIXELS)
  }
  return new CanvasTexture(canvas)
}
