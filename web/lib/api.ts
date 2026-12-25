export type FileNode = {
  id: string
  lines: number
  lang: 'js' | 'ts' | 'tsx' | 'py' | 'java' | 'cpp'
  complexity: number
  cycle: boolean
  syntaxError: boolean
  symbols: { name: string; line: number }[]
  incoming: number
  outgoing: number
  tier: number
  group: string
  xyz: [number, number, number]
}
export type Edge = { source: string; target: string; line: number }
export type Report = {
  nodes: FileNode[]
  edges: Edge[]
  cycles: string[][]
  packages: string[]
  unresolved: { source: string; line: number; spec: string }[]
}
export type Commit = { sha: string; author: string; message: string; date: string }
export type Project = {
  id: string
  name: string
  report: Report
  sources: Record<string, string>
  repo?: string
  ref?: string
  private?: boolean
  shared?: boolean
  history: Commit[]
  skipped: number
}
export type Session = {
  email: string | null
  providers?: string[]
  mailMode?: 'local' | 'smtp' | 'missing'
  github?: string | null
  activity?: boolean
  name?: string
  shared?: Session['projects']
  ai: boolean
  projects: { id: string; name: string; created: number }[]
}
export type Impact = {
  distance: Record<string, number>
  direct: number
  indirect: number
  depth: number
}
export type Reply = {
  facts: string
  explanation: string | null
  refs: { path: string; line: number; end: number; text: string }[]
}
export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const raw = body instanceof File
  const response = await fetch('/api/' + path, {
    method: method || (body !== undefined ? 'POST' : 'GET'),
    headers: {
      'X-Codeverse': '1',
      ...(body !== undefined
        ? { 'Content-Type': raw ? 'application/zip' : 'application/json' }
        : {}),
    },
    body: raw ? body : JSON.stringify(body),
    cache: 'no-store',
    signal:
      (path.startsWith('auth/') || path === 'session') && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30000)
        : undefined,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok)
    throw new Error(
      data?.detail || 'Codeverse could not reach the analyzer. Check the API and try again.',
    )
  return data
}
export const leaf = (path: string) => path.split('/').at(-1)!
export function download(name: string, content: string, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function architecture(report: Report) {
  const groups = [...new Set(report.nodes.map((n) => n.group))]
  const lookup = new Map(report.nodes.map((n) => [n.id, n.group]))
  const links = new Map<string, { source: string; target: string; count: number }>()
  for (const e of report.edges) {
    const source = lookup.get(e.source)!,
      target = lookup.get(e.target)!
    if (source === target) continue
    const k = JSON.stringify([source, target])
    links.set(k, { source, target, count: (links.get(k)?.count || 0) + 1 })
  }
  return { groups, links: [...links.values()] }
}
export function diagramText(r: Report) {
  const { groups, links } = architecture(r)
  const safe = (s: string) => s.replace(/[^a-z0-9._/ -]/gi, '_')
  return [
    'flowchart LR',
    ...groups.map((g, i) => '  G' + i + '["' + safe(g) + '"]'),
    ...links.map(
      (e) =>
        '  G' + groups.indexOf(e.source) + ' -->|' + e.count + '| G' + groups.indexOf(e.target),
    ),
  ].join('\n')
}
export function exportDiagram(r: Report) {
  download('architecture.mmd', diagramText(r))
}
