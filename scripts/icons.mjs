import { Resvg } from '@resvg/resvg-js'
import pngToIco from 'png-to-ico'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const art = fs.readFileSync('src/assets/asterquire.svg', 'utf8')
// Widen the nib's negative space at small taskbar sizes.
function source(size) {
  return size <= 24
    ? art.replace('247 510 V349 A34 34 0 1 1 265 349', '237 510 V358 A46 46 0 1 1 275 358')
    : art
}
function render(size) {
  const pixels = new Resvg(source(size), { fitTo: { mode: 'width', value: size } }).render()
  assert.equal(pixels.width, size)
  assert.equal(pixels.height, size)
  assert.equal(pixels.pixels[3], 0)
  assert.ok(pixels.pixels[4 * (Math.floor(size * 0.44) * size + size / 2) + 3] > 240)
  return pixels.asPng()
}
fs.mkdirSync('dist', { recursive: true })
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const ico = await pngToIco(sizes.map(render))
assert.equal(ico.readUInt32LE(0), 65536)
assert.equal(ico.readUInt16LE(4), sizes.length)
for (const [i, size] of sizes.entries()) {
  const dir = 6 + i * 16
  assert.equal(ico[dir] || 256, size)
  assert.equal(ico[dir + 1] || 256, size)
  assert.ok(ico.readUInt32LE(dir + 12) + ico.readUInt32LE(dir + 8) <= ico.length)
}
fs.writeFileSync('dist/asterquire.ico', ico)
fs.writeFileSync('dist/asterquire.png', render(512))
if (process.platform === 'darwin') fs.writeFileSync('dist/asterquire-mac.png', render(1024))
if (process.argv.includes('--preview')) {
  const panels = ['#10121e', '#f5f5fc'].map((color, i) => {
    const icons = [
      [160, 116, 184],
      [63, 250, 48],
      [135, 250, 32],
      [197, 250, 24],
      [255, 250, 16],
    ].map(
      ([x, y, size]) =>
        '<image x="' +
        (x - size / 2) +
        '" y="' +
        (y - size / 2) +
        '" width="' +
        size +
        '" height="' +
        size +
        '" href="data:image/png;base64,' +
        render(size).toString('base64') +
        '"/>',
    )
    return (
      '<g transform="translate(' +
      i * 320 +
      ' 0)"><rect width="320" height="304" fill="' +
      color +
      '"/>' +
      icons.join('') +
      '</g>'
    )
  })
  const sheet =
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="304">' + panels.join('') + '</svg>'
  fs.writeFileSync('dist/asterquire-preview.png', new Resvg(sheet).render().asPng())
}
