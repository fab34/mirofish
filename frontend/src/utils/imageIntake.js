export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_SOURCE_BYTES = 48 * 1024 * 1024

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { image: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close() }
    } catch { /* Some browsers require native image decoding for valid JPG/PNG. */ }
  }
  const url = URL.createObjectURL(file)
  const image = new Image()
  try {
    image.src = url
    await image.decode()
    return { image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

export async function prepareLayoutImage(file) {
  if (!file.size) throw new Error('瀏覽器沒有讀到圖片內容（0 bytes）。請先將原圖存到本機，再用「選擇檔案」加入。')
  if (file.size <= MAX_IMAGE_BYTES) return { file, originalBytes: null }
  if (file.size > MAX_SOURCE_BYTES) throw new Error('原圖超過 48 MiB，瀏覽器無法安全壓縮。請先縮小原圖再加入。')
  let decoded
  let canvas
  try {
    decoded = await decode(file)
    const { width, height, image } = decoded
    if (!width || !height || width * height > 48_000_000) throw new Error('dimensions')
    canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    const type = /\.png$/i.test(file.name) ? 'image/png' : 'image/jpeg'
    for (const longEdge of [3200, 2560, 2048, 1600, 1200]) {
      const scale = Math.min(1, longEdge / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of type === 'image/png' ? [undefined] : [.92, .83, .74]) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality))
        if (blob?.size && blob.size <= MAX_IMAGE_BYTES && blob.type === type) {
          return { file: new File([blob], file.name, { type, lastModified: file.lastModified }), originalBytes: file.size }
        }
      }
    }
    throw new Error('limit')
  } catch {
    throw new Error('這張圖片太大，無法在瀏覽器壓到 8 MiB 內。請縮小尺寸，或另存為 JPG 再試。')
  } finally {
    decoded?.dispose()
    if (canvas) { canvas.width = 0; canvas.height = 0 }
  }
}
