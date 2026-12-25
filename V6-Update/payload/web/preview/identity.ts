import rows from './id.json'
import bundle from './sample.json'
const state: any = {
  rows,
  handle: 'nova-ray',
  fields: {
    name: 'Nova Ray',
    role: 'Full-stack developer',
    city: 'Hyderabad',
    bio: 'Building tools that make complex systems easier to understand.',
    skills: 'React, Node.js, Python, SQL, Git, Three.js',
    languages: 'TypeScript, Python',
    goals: 'Build accessible developer tools',
    interests: 'Graphics, DevTools',
  },
  options: { complete: true, visible: ['name', 'role', 'skills', 'bio'] },
  assets: [],
  linked: [],
  awards: ['Developer identity', 'First universe'].map((title) => ({ title, created: 1797333000 })),
  alerts: [
    {
      id: '1',
      title: 'Achievement unlocked',
      text: 'First universe · 100 XP',
      created: 1797333000,
      seen: 0,
    },
  ],
  interviews: [],
}
export function offline(path: string, body: any) {
  if (path === 'desk') return structuredClone(state)
  if (path === 'desk/profile') {
    const { handle, fields, ...options } = body
    Object.assign(state, { handle, fields, options })
  } else if (path === 'desk/read') state.alerts.forEach((i: any) => (i.seen = 1))
  else if (path === 'desk/library')
    rows.filter((r) => body.ids.includes(r.id)).forEach((r) => Object.assign(r.meta, body.changes))
  else if (path === 'desk/practice') {
    const p = body.project === 'demo' ? bundle.project : bundle.reference,
      n = p.report.nodes[0]
    const id = String(Date.now()),
      record = {
        ...body,
        id,
        evidence: { ...n, path: n.id, line: 1 },
        excerpt: p.sources[n.id as keyof typeof p.sources],
        question:
          'How would you change ' + n.id + ' without breaking its ' + n.incoming + ' dependents?',
      }
    state.interviews.unshift({ id, record, created: Date.now() / 1000 })
    return record
  } else if (path.startsWith('desk/practice/')) {
    const i = state.interviews.find((q: any) => q.id === path.split('/').pop())
    return (i.record = {
      ...i.record,
      ...body,
      elapsed: Math.round(Date.now() / 1000 - i.created),
      checks: {
        'Mentions testing': /test/i.test(body.answer),
        'Discusses risk': /risk/i.test(body.answer),
      },
    })
  } else throw new Error('Requires a running local server.')
  return { ok: true }
}
