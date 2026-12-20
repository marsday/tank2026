import test from 'node:test'
import assert from 'node:assert/strict'
import { LENGTH, RATE, renderScore } from '../src/music.ts'

test('Battle score renders a stereo loop with headroom and no silent measures', async () => {
  const left = new Float32Array(LENGTH),
    right = new Float32Array(LENGTH)
  await renderScore(left, right)
  assert.equal(LENGTH / RATE, 51.2)
  let peak = 0,
    stereo = 0
  const bar = LENGTH / 32
  for (let start = 0; start < LENGTH; start += bar) {
    let energy = 0
    for (let i = start; i < start + bar; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
      energy += left[i] ** 2 + right[i] ** 2
      stereo += (left[i] - right[i]) ** 2
    }
    assert.ok(Math.sqrt(energy / (bar * 2)) > 0.03)
  }
  assert.ok(peak < 1)
  assert.ok(Math.sqrt(stereo / LENGTH) > 0.01)
})
