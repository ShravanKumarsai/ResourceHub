import sharp from 'sharp'

export async function verifyImage(bytes: Uint8Array, type: string) {
  // Force decoding with bounded dimensions. Header-only checks miss truncated images.
  try {
    const image = sharp(bytes, { failOn: 'warning', limitInputPixels: 32_000_000, sequentialRead: true })
    const info = await image.metadata()
    if (info.width > 8192 || info.height > 8192 || (info.pages ?? 1) !== 1 ||
      'image/' + info.format !== type) throw new Error()
    await image.resize(1,1,{fit:'fill'}).raw().toBuffer()
  } catch {
    throw new Error('This image could not be verified. Export it as a single image and try again.')
  }
}
