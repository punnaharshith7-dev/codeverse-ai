import type { Project, Report, Edge } from './api'
export type Quality = {
  reach: Record<string, number>
  components: string[][]
  duplicateGroups: string[][]
  entries: string[]
  isolated: string[]
  checks: { name: string; value: number; limit: number }[]
}
export const isTest = (path: string) =>
  /(^|\/)(__tests__|tests?|specs?)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(py|cpp|cc|cxx)$|Tests?\.java$/i.test(
    path,
  )

// Edges are stored in importer -> dependency order even when traversal is reversed.
export function visit(r: Report, roots: string[], reverse = false) {
  const adjacent = new Map<string, Edge[]>()
  for (const e of r.edges) {
    const k = reverse ? e.target : e.source
    if (!adjacent.has(k)) adjacent.set(k, [])
    adjacent.get(k)!.push(e)
  }
  const queue = [...new Set(roots)]
  const distance = new Map(queue.map((k) => [k, 0]))
  const parent = new Map<string, Edge>()
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i]
    for (const e of adjacent.get(path) || []) {
      const next = reverse ? e.source : e.target
      if (distance.has(next)) continue
      distance.set(next, distance.get(path)! + 1)
      parent.set(next, e)
      queue.push(next)
    }
  }
  function pathTo(end: string) {
    if (!distance.has(end)) return null
    const path: Edge[] = []
    while (parent.has(end)) {
      const e = parent.get(end)!
      path.push(e)
      end = reverse ? e.target : e.source
    }
    return path.reverse()
  }
  return { distance, pathTo, affected: queue.filter((k) => parent.has(k)) }
}

export function contrast(base: Project, now: Project) {
  const files = [...new Set([...Object.keys(base.sources), ...Object.keys(now.sources)])].sort()
  const changed = files.filter((k) => base.sources[k] !== now.sources[k])
  const added = changed.filter((k) => !(k in base.sources)),
    removed = changed.filter((k) => !(k in now.sources))
  const modified = changed.filter((k) => k in now.sources && k in base.sources)
  const before = new Map(base.report.nodes.map((n) => [n.id, n.complexity]))
  const complexity = new Map(now.report.nodes.map((n) => [n.id, n.complexity]))
  const delta = (id: string) => (complexity.get(id) || 0) - (before.get(id) || 0)
  const key = (e: Edge) => JSON.stringify([e.source, e.target])
  const missing = (a: Report, b: Report) => {
    const other = new Set(b.edges.map(key))
    return a.edges.filter((e) => !other.has(key(e)))
  }
  const prior = visit(base.report, changed, true),
    current = visit(now.report, changed, true)
  const review = [...new Set([...prior.affected, ...current.affected])].filter(
    (k) => k in now.sources,
  )
  const signature = (g: string[]) => JSON.stringify([...g].sort())
  const groups = new Set(base.report.cycles.map(signature))
  return {
    changed,
    added,
    removed,
    modified,
    delta,
    review,
    addedLinks: missing(now.report, base.report),
    removedLinks: missing(base.report, now.report),
    newGroups: now.report.cycles.filter((g) => !groups.has(signature(g))),
  }
}

export function findText(p: Project, query: string, sensitive: boolean, mode: 'Text' | 'Symbols') {
  const hits: { path: string; line: number; snippet: string }[] = []
  const normalize = (s: string) => (sensitive ? s : s.toLowerCase())
  const term = normalize(query.trim())
  if (!term) return hits
  for (const n of p.report.nodes) {
    const lines = mode === 'Text' ? p.sources[n.id].split(/\r?\n/) : n.symbols.map((s) => s.name)
    for (const [index, line] of lines.entries()) {
      const start = normalize(line).indexOf(term)
      if (start < 0) continue
      hits.push({
        path: n.id,
        line: mode === 'Text' ? index + 1 : n.symbols[index].line,
        snippet: line.slice(Math.max(0, start - 50), start + 100).trim(),
      })
      if (hits.length === 200) return hits
    }
  }
  return hits
}

export function blocked(r: Report, from: string, to: string) {
  const inside = (p: string, g: string) =>
    g === '(root)' ? !p.includes('/') : p.startsWith(g + '/')
  return r.edges.filter((e) => inside(e.source, from) && inside(e.target, to))
}

export function markdown(p: Project, q: Quality, roots: string[]) {
  const walk = visit(p.report, roots, true)
  const escape = (s: string) => s.replace(/[\\`<>*_[\]#!|]/g, '_').replace(/[\r\n]/g, ' ')
  const results = [
    '# ' + escape(p.name),
    '',
    '## Static quality checks',
    '',
    ...q.checks.map(
      (c) =>
        '- ' +
        (c.value > c.limit ? 'Review' : 'Pass') +
        ' — ' +
        c.name +
        ' ' +
        c.value +
        ' (limit ' +
        c.limit +
        ')',
    ),
    '',
    '## Proposed changes',
    '',
    ...roots.map((s) => '- ' + escape(s)),
    '',
    '## Potential dependents',
    '',
    ...walk.affected.map(
      (k) =>
        '- ' +
        escape(k) +
        ' · ' +
        walk.distance.get(k) +
        ' hops' +
        (isTest(k) ? ' · test candidate' : ''),
    ),
    '',
    '## Reach and complexity',
    '',
    '| File | Transitive importers | Complexity |',
    '|---|---:|---:|',
    ...p.report.nodes.map(
      (n) => '| ' + escape(n.id) + ' | ' + q.reach[n.id] + ' | ' + n.complexity + ' |',
    ),
    '',
    'Reachability indicates possible impact. No code or tests were executed.',
  ]
  return results.join('\n')
}
