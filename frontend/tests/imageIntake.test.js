import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareLayoutImage, MAX_IMAGE_BYTES } from '../src/utils/imageIntake.js'

test('small image is preserved byte-for-byte, including an exact-limit file', async () => {
  for (const bytes of [100, MAX_IMAGE_BYTES]) {
    const original = new File([new Uint8Array(bytes)], 'photo.jpg', {type: 'image/jpeg'})
    assert.equal((await prepareLayoutImage(original)).file, original)
  }
})
test('zero bytes and files beyond the browser budget get distinct guidance', async () => {
  await assert.rejects(prepareLayoutImage(new File([], 'empty.png')), /0 bytes/)
  await assert.rejects(prepareLayoutImage({size: 49 * 1024 * 1024}), /48 MiB/)
})
test('oversize JPEG reduces quality, preserves ratio, and returns an acceptable file', async (t) => {
  let released = false
  const canvas = {width: 0, height: 0, getContext: () => ({drawImage(){}}),
    toBlob(cb, type, quality) {
      assert.equal(this.width / this.height, 2)
      cb(new Blob([new Uint8Array(quality > .9 ? MAX_IMAGE_BYTES + 1 : 1024)], {type}))
    }
  }
  globalThis.createImageBitmap = async () => ({width: 4000,height: 2000,close(){released=true}})
  globalThis.document = {createElement: () => canvas}
  t.after(() => { delete globalThis.createImageBitmap; delete globalThis.document })
  const original = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'photo.JPG', {type:'image/jpeg'})
  const result = await prepareLayoutImage(original)
  assert.equal(result.file.name, original.name)
  assert.equal(result.file.type, 'image/jpeg')
  assert.equal(result.file.size, 1024)
  assert.equal(result.originalBytes, original.size)
  assert.equal(released, true)
})
