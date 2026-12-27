import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8')
const palette = new Map([['white', '#ffffff']])
for (const [, name, hex] of css.matchAll(/--(?:color-)?([a-z-]+):\s*(#[\da-f]{6});/gi)) {
  palette.set(name, hex)
}

// WCAG relative luminance of opaque sRGB colours.
function luminance(token) {
  const value = palette.get(token)
  assert.ok(value, 'Missing colour ' + token)
  const [r, g, b] = value.slice(1).match(/../g).map(pair => {
    const v = parseInt(pair, 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}

function check(foreground, background, minimum = 4.5) {
  const a = luminance(foreground)
  const b = luminance(background)
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  assert.ok(ratio >= minimum, foreground + ' on ' + background + ' has contrast ' + ratio)
}

test('every booking and incident badge meets AA for small text', () => {
  for (const state of ['pending', 'approved', 'rejected', 'completed', 'info', 'maintenance']) {
    check('status-' + state, 'status-' + state + '-bg')
  }
  check('white', 'status-critical')
  check('white', 'navy')
  check('ink-muted', 'surface')
})

test('primary actions, links, and supporting text meet AA', () => {
  for (const background of ['action', 'action-hover']) check('ink', background)
  for (const background of ['white', 'canvas', 'teal-soft', 'surface']) {
    check('link', background)
    check('ink-muted', background)
  }
  check('emphasis', 'navy')
  check('input', 'white', 3)
  check('input', 'canvas', 3)
})
