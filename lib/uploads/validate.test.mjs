import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEvidence, validateUpload } from './validate.ts'

const file = (contents, type = 'image/png') => new File([contents], 'report', { type })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

test('empty selections are allowed but individual files and batches are limited', async () => {
  await validateEvidence([])
  await assert.rejects(validateEvidence(Array(9).fill(file(png))), /eight files/)
  await assert.rejects(validateEvidence([file('')]), /nonempty/)
  await assert.rejects(validateUpload(file(Buffer.alloc(5242881)), 'resource'), /5 MB/)
  await assert.rejects(validateEvidence([file(Buffer.alloc(10485761))]), /10 MB/)
  await assert.rejects(validateEvidence([file('<svg/>', 'image/svg+xml')]), /Choose a JPEG/)
})

test('only evidence can include PDFs with matching headers and end markers', async () => {
  const pdf = file('%PDF-1.7\n%%EOF\n', 'application/pdf')
  await validateEvidence([pdf])
  await assert.rejects(validateUpload(pdf, 'resource'), /Choose a JPEG/)
  await assert.rejects(validateEvidence([file('%PDF-1.7\n', 'application/pdf')]), /incomplete/)
  await assert.rejects(validateEvidence([file(png, 'application/pdf')]), /incomplete/)
})

test('reject incorrect signatures and large declared dimensions before decoding', async () => {
  await assert.rejects(validateEvidence([file(png, 'image/jpeg')]), /contents/)
  await assert.rejects(validateEvidence([file(png, 'image/webp')]), /contents/)
  const large = Buffer.from(png)
  large.writeUInt32BE(7500, 16)
  large.writeUInt32BE(7500, 20)
  await assert.rejects(validateEvidence([file(large)]), /32 megapixels/)
  await assert.rejects(validateUpload(file(png.subarray(0, 10)), 'resource'), /contents/)
})

test('require browser decoding and release even excessively large decoded images', async () => {
  let released = 0
  const original = globalThis.createImageBitmap
  try {
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close: () => released++ })
    await validateUpload(file(png), 'resource')
    const jpg = Buffer.from('ffd8ffc00008080001000101ffd9', 'hex')
    const webp = Buffer.from('5249464612000000574542505650384c050000002f0000000000', 'hex')
    await validateEvidence([file(jpg, 'image/jpeg'), file(webp, 'image/webp')])
    globalThis.createImageBitmap = async () => ({ width: 8193, height: 1, close: () => released++ })
    await assert.rejects(validateEvidence([file(png)]), /8192/)
    assert.equal(released, 4)
    globalThis.createImageBitmap = async () => { throw new Error('Decode failed') }
    await assert.rejects(validateEvidence([file(png)]), /could not be read/)
  } finally {
    if (original === undefined) delete globalThis.createImageBitmap
    else globalThis.createImageBitmap = original
  }
})
