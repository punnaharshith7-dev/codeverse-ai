export const chapters = ['Overview', 'Map', 'Impact', 'Trace', 'Compare', 'Start']
export function progress() {
  const distance = Math.max(1, document.documentElement.scrollHeight - innerHeight)
  return Math.max(0, Math.min(chapters.length - 1, (scrollY / distance) * (chapters.length - 1)))
}
export const ease = (p: number) => {
  const x = Math.max(0, Math.min(1, p))
  return x * x * (3 - 2 * x)
}
