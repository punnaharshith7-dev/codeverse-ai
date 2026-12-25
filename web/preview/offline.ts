import { offline } from './identity'
import bundle from './sample.json'
export * from '../lib/api'
export async function api(path: string, body?: { path: string; query?: string }) {
  if (path.startsWith('desk')) return offline(path, body)
  if (path.startsWith('projects/demo/frame/'))
    return bundle.frames[path.split('/').at(-1)! as keyof typeof bundle.frames]
  if (path === 'session') return { ai: false, email: null, projects: [] }
  if (path === 'projects/reference') return bundle.reference
  if (path === 'projects/demo/quality') return bundle.quality
  if (path === 'projects/demo') return bundle.project
  const key = body?.path as keyof typeof bundle.impacts
  if (path.endsWith('/impact')) return bundle.impacts[key]
  if (path.endsWith('/ask')) {
    const q = body?.query?.toLowerCase() || ''
    const data = bundle.answers[key]
    if (/cycle|circular/.test(q)) return data['Where are the cycles?']
    if (/health|complex/.test(q)) return data['Which file is most complex?']
    const result = Object.entries(bundle.project.sources)
      .map(([path, text]) => {
        const lines = text.split('\n'),
          terms = q.split(/\W+/).filter((t) => t.length > 2)
        const score = (s: string) => terms.filter((t) => s.toLowerCase().includes(t)).length
        const idx = lines.map(score).reduce((prev, n, i) => (n > score(lines[prev]) ? i : prev), 0)
        return {
          path,
          text: lines.slice(idx, idx + 8).join('\n'),
          line: idx + 1,
          end: Math.min(idx + 8, lines.length),
          score: score(path) * 3 + score(lines[idx]),
        }
      })
      .sort((a, b) => b.score - a.score)
    return { ...data['Selected file'], refs: result.slice(0, 5) }
  }
  throw new Error('Start the full app to connect an account or repository.')
}
