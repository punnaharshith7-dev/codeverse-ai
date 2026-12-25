// Mutable pose shared by both renderers. No form value enters this controller.
export const constrain = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export class Flight {
  time = 0
  yaw = 0
  pitch = 0
  zoom = 1
  velocity = 0
  roll = 0
  x = 0
  y = 0
  focus = 0
  pulse = 2
  running = false
  targetZoom = 1
  private targetX = 0
  private targetY = 0
  private targetFocus = 0
  private drag?: { id: number; x: number; y: number; t: number; distance: number }
  private dirty = true
  get held() {
    return !!this.drag
  }
  get power() {
    return this.pulse < 1 ? Math.sin(this.pulse * Math.PI) ** 2 : 0
  }
  point(x: number, y: number) {
    this.targetX = x
    this.targetY = y
  }
  signal(level: number) {
    if (this.targetFocus === level) return
    this.targetFocus = level
    if (level && this.running) this.flash()
  }
  flash() {
    if (this.running) this.pulse = 0
  }
  magnify(delta: number) {
    this.targetZoom = constrain(this.targetZoom + delta, 0.72, 1.42)
    this.dirty = true
  }
  turn(dx: number, dy: number) {
    this.yaw += dx
    this.pitch = constrain(this.pitch + dy, -1.18, 1.18)
    this.roll = constrain(this.roll + dx * 0.19, -0.75, 0.75)
    this.dirty = true
  }
  reset() {
    this.yaw = this.pitch = this.roll = this.velocity = 0
    this.targetZoom = 1
    this.pulse = 2
    this.drag = undefined
    this.dirty = true
  }
  start(id: number, x: number, y: number, t: number) {
    if (this.drag) return
    this.velocity = 0
    this.drag = { id, x, y, t, distance: 0 }
  }
  move(id: number, x: number, y: number, t: number, span: number) {
    const last = this.drag
    if (!last || last.id !== id) return
    const dx = x - last.x,
      dy = y - last.y
    const scale = 5 / Math.max(210, span)
    this.turn(dx * scale, dy * scale * 0.81)
    this.velocity = constrain((dx * scale * 1000) / Math.max(9, t - last.t), -4, 4)
    this.drag = { id, x, y, t, distance: last.distance + Math.hypot(dx, dy) }
  }
  end(id: number, t: number, cancel = false) {
    if (this.drag?.id !== id) return
    if (cancel || t - this.drag.t > 100 || !this.running) this.velocity = 0
    if (!cancel && this.drag.distance < 6) {
      this.flash()
      this.velocity = 0
    }
    this.drag = undefined
  }
  update(step: number) {
    const dt = constrain(step, 0, 0.055)
    const draw = this.running || this.dirty
    this.dirty = false
    if (!this.running) {
      this.zoom = this.targetZoom
      this.velocity = 0
      return draw
    }
    this.time += dt
    this.pulse = Math.min(2, this.pulse + dt * 0.92)
    if (!this.drag && Math.abs(this.velocity) > 0.001) {
      this.turn(this.velocity * dt, 0)
      this.velocity *= Math.exp(-3.4 * dt)
    }
    const a = 1 - Math.exp(-7 * dt)
    this.x += (this.targetX - this.x) * a
    this.y += (this.targetY - this.y) * a
    this.zoom += (this.targetZoom - this.zoom) * a
    this.focus += (this.targetFocus - this.focus) * a
    return draw
  }
}
export function randomStream() {
  let s = 83421
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}
export type SceneRenderer = {
  resize: (width: number, height: number) => void
  draw: () => void
  dispose: () => void
}
