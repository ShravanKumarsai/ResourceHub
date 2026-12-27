// Shared by browser feedback and server-side verification of the stored object.
const MB = 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function checkSize(width: number, height: number) {
  if (!(width >= 1 && height >= 1 && width <= 8192 && height <= 8192 && width * height <= 32_000_000)) {
    throw new Error('Choose a smaller image, up to 32 megapixels and 8192 pixels on either side.')
  }
}

// Read declared dimensions before asking the browser to allocate a decoded bitmap.
function dimensions(bytes: Uint8Array, type: string): [number, number] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const text = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length))
  if (type === 'image/png' && bytes.length >= 33 &&
      text(0, 8) === '\x89PNG\r\n\x1a\n' && view.getUint32(8) === 13 && text(12, 4) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)]
  }
  if (type === 'image/webp' && bytes.length >= 26 && text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP' &&
      view.getUint32(4, true) + 8 === bytes.length) {
    const chunk = text(12, 4)
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const size = view.getUint32(21, true)
      return [(size & 0x3fff) + 1, ((size >>> 14) & 0x3fff) + 1]
    }
    if (bytes.length >= 30 && chunk === 'VP8X') {
      const read24 = (offset: number) => view.getUint16(offset, true) + bytes[offset + 2] * 65536
      return [read24(24) + 1, read24(27) + 1]
    }
    if (bytes.length >= 30 && chunk === 'VP8 ' && text(23, 3) === '\x9d\x01\x2a') {
      return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
    }
  }
  if (type === 'image/jpeg' && text(0, 2) === '\xff\xd8') {
    let offset = 2
    while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
      while (bytes[offset] === 0xff) offset++
      const marker = bytes[offset++]
      if (offset + 2 > bytes.length || marker === 0xda || marker === 0xd9) return null
      const size = view.getUint16(offset)
      if (size < 2 || offset + size > bytes.length) return null
      if (size >= 8 && [0xc0, 0xc1, 0xc2, 0xc3].includes(marker)) {
        return [view.getUint16(offset + 5), view.getUint16(offset + 3)]
      }
      offset += size
    }
  }
  return null
}

export async function validateUploadBytes(file: Blob, purpose: 'resource' | 'evidence', path?: string) {
  const limit = purpose === 'resource' ? 5 : 10
  if (file.size < 1 || file.size > limit * MB) {
    throw new Error(`Select a nonempty file no larger than ${limit} MB.`)
  }
  const pdf = purpose === 'evidence' && file.type === 'application/pdf'
  if (!pdf && !IMAGE_TYPES.includes(file.type)) {
    throw new Error(purpose === 'resource'
      ? 'Choose a JPEG, PNG or WebP image.'
      : 'Choose a JPEG, PNG, WebP or PDF file.')
  }
  const suffix = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
  if (path !== undefined && !path.endsWith('.' + suffix)) throw new Error('File extension does not match the content type.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (pdf) {
    const header = new TextDecoder().decode(bytes.subarray(0, 10))
    const end = new TextDecoder().decode(bytes.slice(-1024)).trimEnd()
    if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) || !end.endsWith('%%EOF')) {
      throw new Error('This PDF appears incomplete or invalid. Try exporting it again.')
    }
    return bytes
  }
  const size = dimensions(bytes, file.type)
  if (!size) throw new Error('The file contents do not match the selected image format.')
  checkSize(...size)
  return bytes
}

export async function validateUpload(file: File, purpose: 'resource' | 'evidence') {
  await validateUploadBytes(file, purpose)
  if (file.type === 'application/pdf') return
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('The image could not be read. Try exporting it again.')
  })
  try {
    checkSize(bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

export async function validateEvidence(files: File[]) {
  if (files.length > 8) throw new Error('Attach up to eight files.')
  // Finish validation of the whole selection before the first upload.
  for (const file of files) await validateUpload(file, 'evidence')
}
