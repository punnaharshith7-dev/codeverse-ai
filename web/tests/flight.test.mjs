import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight } from '../components/space/flight.ts'
import { direction } from '../components/space/paths.ts'

test('a single primary pointer controls the scene and cancellation stops inertia', () => {
  const r = new Flight()
  r.running = true
  r.start(1, 0, 0, 0)
  r.start(2, 3, 4, 5)
  r.move(2, 100, 100, 10, 500)
  r.end(2, 10)
  assert.equal(r.held, true)
  assert.equal(r.yaw, 0)
  r.move(1, 300, 200, 30, 500)
  assert.equal(r.yaw, 3)
  assert.equal(r.pitch, 1.18)
  r.end(1, 35, true)
  r.update(0.01)
  assert.equal(r.yaw, 3)
  assert.equal(r.velocity, 0)
})
test('motion stays bounded after slow frames and coasts to rest', () => {
  const r = new Flight()
  r.running = true
  r.start(1, 0, 0, 0)
  r.move(1, -300, 0, 2, 0)
  r.end(1, 4)
  const start = r.yaw
  r.update(10)
  assert.ok(r.yaw < start && r.yaw > start - 0.23)
  for (let i = 0; i < 100; i++) r.update(0.04)
  assert.ok(Math.abs(r.velocity) < 0.002)
})
test('manual controls redraw only on demand while paused', () => {
  const r = new Flight()
  assert.ok(r.update(0))
  r.flash()
  r.signal(1)
  r.point(1, 1)
  assert.equal(r.update(0.02), false)
  assert.equal(r.focus + r.time + r.power + r.x + r.y, 0)
  r.magnify(100)
  r.turn(0.5, 0.6)
  assert.ok(r.update(0.02))
  assert.equal(r.zoom, 1.42)
  assert.equal(r.update(0.02), false)
  r.magnify(-100)
  r.update(0.02)
  assert.equal(r.zoom, 0.72)
  r.reset()
  r.update(0.02)
  assert.deepEqual([r.yaw, r.pitch, r.zoom, r.roll], [0, 0, 1, 0])
})
test('taps trigger a finite pulse and pause freezes it', () => {
  const r = new Flight()
  r.running = true
  r.start(0, 50, 50, 10)
  r.end(0, 50)
  for (let i = 0; i < 10; i++) r.update(0.055)
  assert.ok(r.power > 0.99)
  const energy = r.power
  r.running = false
  r.update(0.05)
  assert.equal(r.power, energy)
  r.running = true
  for (let i = 0; i < 15; i++) r.update(0.055)
  assert.equal(r.power, 0)
})
test('graph pulses follow imports normally and only advance down impact layers', () => {
  const d = { entry: 2, screen: 1, store: 1, api: 0 }
  assert.equal(direction('entry', 'screen', 'screen'), 1)
  assert.equal(direction('screen', 'api', 'screen'), 1)
  assert.equal(direction('screen', 'api', 'store'), 0)
  assert.equal(direction('entry', 'screen', 'api', d), -1)
  assert.equal(direction('screen', 'api', 'api', d), -1)
  assert.equal(direction('store', 'screen', 'api', d), 0)
  assert.equal(direction('api', 'screen', 'api', d), 0)
  assert.equal(direction('entry', 'absent', 'api', d), 0)
})
