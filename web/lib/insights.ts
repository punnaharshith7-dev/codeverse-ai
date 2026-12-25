import type { Commit, Edge, FileNode, Report } from './api'

type Cell = { from: number; to: number; edges: Edge[] }
export function matrix(report: Report) {
  const names = [...new Set(report.nodes.map((n) => n.group))].sort()
  const group = new Map(report.nodes.map((n) => [n.id, n.group]))
  const index = new Map(names.map((g, i) => [g, i]))
  const cells = new Map<number, Cell>()
  for (const e of report.edges) {
    const from = index.get(group.get(e.source)!)!,
      to = index.get(group.get(e.target)!)!
    const key = from * names.length + to
    if (!cells.has(key)) cells.set(key, { from, to, edges: [] })
    cells.get(key)!.edges.push(e)
  }
  return { names, cells, max: Math.max(1, ...[...cells.values()].map((c) => c.edges.length)) }
}

// One reverse traversal per node. Store the nearest test witness, including every source line.
// Reach counts unique downstream files even for diamonds or cycles.
export function rankFiles(report: Report, isTest: (s: string) => boolean) {
  const incoming = new Map(report.nodes.map((n) => [n.id, [] as Edge[]]))
  for (const e of report.edges) incoming.get(e.target)!.push(e)
  const tests = new Set(report.nodes.filter((n) => isTest(n.id)).map((n) => n.id))
  return report.nodes
    .map((n) => {
      const seen = new Set([n.id]),
        queue = [n.id],
        toward = new Map<string, Edge>()
      const witnesses: string[] = []
      for (const id of queue) {
        for (const edge of incoming.get(id)!) {
          if (seen.has(edge.source)) continue
          seen.add(edge.source)
          queue.push(edge.source)
          toward.set(edge.source, edge)
          if (tests.has(edge.source)) witnesses.push(edge.source)
        }
      }
      const route: Edge[] = []
      let cursor = witnesses[0]
      while (toward.has(cursor)) {
        const e = toward.get(cursor)!
        route.push(e)
        cursor = e.target
      }
      return {
        ...n,
        reach: seen.size - 1,
        score: seen.size * n.complexity,
        test: tests.has(n.id),
        witnesses,
        route,
      }
    })
    .sort((a, b) => b.score - a.score || b.incoming - a.incoming || a.id.localeCompare(b.id))
}

export function tileFiles(nodes: FileNode[]) {
  type Tile = { id: string; x: number; y: number; w: number; h: number }
  const boxes: Tile[] = []
  const weights = nodes.map((n) => Math.max(1, n.lines))
  const sum = weights.reduce((a, b) => a + b, 0)
  function place(
    start: number,
    end: number,
    total: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    if (end === start) return
    if (end - start === 1) {
      boxes.push({ id: nodes[start].id, x, y, w, h })
      return
    }
    let at = start + 1,
      part = weights[start]
    while (at < end - 1 && Math.abs(part + weights[at] - total / 2) < Math.abs(part - total / 2))
      part += weights[at++]
    const f = part / total
    if (w * 1.45 > h) {
      place(start, at, part, x, y, w * f, h)
      place(at, end, total - part, x + w * f, y, w * (1 - f), h)
    } else {
      place(start, at, part, x, y, w, h * f)
      place(at, end, total - part, x, y + h * f, w, h * (1 - f))
    }
  }
  place(0, nodes.length, sum, 0, 0, 100, 100)
  return boxes
}

// Tarjan's algorithm runs on a temporary graph. Removed edges are indices in the original report.
export function experiment(report: Report, removed: Set<number>) {
  const links = new Map(report.nodes.map((n) => [n.id, [] as string[]]))
  report.edges.forEach((e, i) => {
    if (!removed.has(i)) links.get(e.source)!.push(e.target)
  })
  const index = new Map<string, number>(),
    low = new Map<string, number>(),
    stack: string[] = [],
    active = new Set<string>(),
    cycles: string[][] = []
  function walk(v: string) {
    const order = index.size
    index.set(v, order)
    low.set(v, order)
    active.add(v)
    stack.push(v)
    for (const target of links.get(v)!) {
      if (!index.has(target)) {
        walk(target)
        low.set(v, Math.min(low.get(v)!, low.get(target)!))
      } else if (active.has(target)) {
        low.set(v, Math.min(low.get(v)!, index.get(target)!))
      }
    }
    if (low.get(v) === order) {
      const group: string[] = []
      while (stack.length) {
        const id = stack.pop()!
        active.delete(id)
        group.push(id)
        if (id === v) break
      }
      if (group.length > 1 || links.get(v)!.includes(v)) cycles.push(group.sort())
    }
  }
  for (const node of report.nodes) if (!index.has(node.id)) walk(node.id)
  return {
    cycles,
    files: cycles.flat().length,
    imports: report.edges.length - report.edges.filter((_, i) => removed.has(i)).length,
  }
}

export function activity(commits: Commit[]) {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 6 }, () => [] as Commit[]))
  const authors = new Map<string, number>()
  for (const commit of commits) {
    const date = new Date(commit.date)
    if (!Number.isFinite(+date)) continue
    grid[(date.getUTCDay() + 6) % 7][Math.floor(date.getUTCHours() / 4)].push(commit)
    authors.set(commit.author, (authors.get(commit.author) || 0) + 1)
  }
  return { grid, authors: [...authors.entries()].sort((a, b) => b[1] - a[1]) }
}

function xml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
export function matrixSvg(
  title: string,
  m: ReturnType<typeof matrix>,
  row: number,
  column: number,
  size = 10,
) {
  const ys = m.names.slice(row, row + size),
    xs = m.names.slice(column, column + size)
  const width = Math.max(540, xs.length * 44 + 238),
    height = ys.length * 44 + 269
  const elements = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="monospace" font-size="12" fill="#e7e3fc"><rect width="100%" height="100%" fill="#0d0c15"/><text x="24" y="35" font-size="16">CODEVERSE / Import matrix</text><text x="24" y="60">${xml(title.slice(0, 55))}</text><text x="24" y="85">Rows import columns · counts are file pairs</text>`,
  ]
  xs.forEach((label, i) =>
    elements.push(
      `<text transform="translate(${230 + i * 44},203) rotate(-55)">${xml(label.slice(0, 15))}</text>`,
    ),
  )
  ys.forEach((label, y) => {
    elements.push(
      `<text x="202" text-anchor="end" y="${243 + y * 44}">${xml(label.slice(0, 24))}</text>`,
    )
    xs.forEach((_, x) => {
      const n = m.cells.get((row + y) * m.names.length + column + x)?.edges.length || 0
      elements.push(
        `<rect x="${214 + x * 44}" y="${218 + y * 44}" width="40" height="40" rx="5" fill="#935cff" opacity="${n ? 0.32 + 0.55 * Math.sqrt(n / m.max) : 0.07}"/><text x="${234 + x * 44}" y="${243 + y * 44}" text-anchor="middle">${n || '·'}</text>`,
      )
    })
  })
  return elements.join('') + '</svg>'
}
