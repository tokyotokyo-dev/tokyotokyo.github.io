export const MAX_BYTES = 24 * 1024 * 1024
const MAX_SIDE = 2048
const MAX_PIXELS = 4_000_000
type Header = { width: number; height: number; orientation: number }
export type Photo = { pixels: ImageData; name: string; originalWidth: number; originalHeight: number; reduced: boolean; demo: boolean }

function readHeader(bytes: ArrayBuffer): Header | null {
  const v = new DataView(bytes)
  if (v.byteLength < 32) return null
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    return { width: v.getUint32(16), height: v.getUint32(20), orientation: 1 }
  }
  if (v.getUint16(0) === 0xffd8) {
    let p = 2, width = 0, height = 0, orientation = 1
    while (p + 4 < v.byteLength) {
      if (v.getUint8(p) !== 0xff) break
      const marker = v.getUint8(p + 1)
      if (marker === 0xda || marker === 0xd9) break
      if (marker === 0xff) { p++; continue }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue }
      const length = v.getUint16(p + 2)
      if (length < 2 || p + 2 + length > v.byteLength) break
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) {
        height = v.getUint16(p + 5); width = v.getUint16(p + 7)
      }
      if (marker === 0xe1 && length > 16 && v.getUint32(p + 4) === 0x45786966) {
        const tiff = p + 10
        const little = v.getUint16(tiff) === 0x4949
        const offset = tiff + v.getUint32(tiff + 4, little)
        if (offset >= tiff && offset + 2 < p + 2 + length) {
          const count = Math.min(v.getUint16(offset, little), 128)
          for (let n = 0; n < count; n++) {
            const entry = offset + 2 + n * 12
            if (entry + 12 > p + 2 + length) break
            if (v.getUint16(entry, little) === 0x0112) orientation = v.getUint16(entry + 8, little)
          }
        }
      }
      p += 2 + length
    }
    return width && height ? { width, height, orientation } : null
  }
  if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    const chunk = v.getUint32(12)
    if (chunk === 0x56503858) return { width: 1 + v.getUint8(24) + (v.getUint8(25) << 8) + (v.getUint8(26) << 16), height: 1 + v.getUint8(27) + (v.getUint8(28) << 8) + (v.getUint8(29) << 16), orientation: 1 }
    if (chunk === 0x5650384c && v.getUint8(20) === 0x2f) {
      const bits = v.getUint32(21, true)
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, orientation: 1 }
    }
    if (chunk === 0x56503820) return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, orientation: 1 }
  }
  return null
}

export async function decodePhoto(blob: Blob, name: string, demo = false): Promise<Photo> {
  if (blob.size > MAX_BYTES) throw new Error('Файл больше 24 МБ. Выберите фото меньшего размера.')
  if (!blob.size) throw new Error('Файл пуст. Выберите другое фото.')
  const bytes = await blob.slice(0, 1024 * 1024).arrayBuffer()
  const header = readHeader(bytes)
  if (!header) throw new Error('Не удалось прочитать фото. Выберите JPEG, PNG или WebP.')
  const rotated = header.orientation >= 5 && header.orientation <= 8
  const originalWidth = rotated ? header.height : header.width
  const originalHeight = rotated ? header.width : header.height
  if (!originalWidth || !originalHeight || originalWidth * originalHeight > 80_000_000 || Math.max(originalWidth, originalHeight) > 60000) {
    throw new Error('Фото слишком большое. Уменьшите его до 80 мегапикселей и загрузите снова.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(originalWidth, originalHeight), Math.sqrt(MAX_PIXELS / (originalWidth * originalHeight)))
  const width = Math.max(1, Math.round(originalWidth * scale))
  const height = Math.max(1, Math.round(originalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Не удалось открыть редактор. Обновите страницу.')
  let bitmap: ImageBitmap | null = null
  try {
    if (typeof createImageBitmap === 'function') {
      try { bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: width, resizeHeight: height, resizeQuality: 'high' }) } catch { /* Decode with the browser image element below. */ }
    }
    if (bitmap) context.drawImage(bitmap, 0, 0, width, height)
    else {
      const url = URL.createObjectURL(blob)
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        context.drawImage(image, 0, 0, width, height)
      } finally { URL.revokeObjectURL(url) }
    }
    return { pixels: context.getImageData(0, 0, width, height), name, originalWidth, originalHeight, reduced: scale < 1, demo }
  } catch {
    throw new Error('Фото повреждено или формат не поддерживается. Выберите другой JPEG, PNG или WebP.')
  } finally { bitmap?.close() }
}
