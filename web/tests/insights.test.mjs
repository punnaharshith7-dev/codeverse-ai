import test from 'node:test'
import assert from 'node:assert/strict'
import { activity, matrix, matrixSvg, rankFiles, tileFiles, experiment } from '../lib/insights.ts'
import { isTest } from '../lib/review.ts'
import bundle from '../preview/sample.json' with { type: 'json' }
const r = bundle.project.report
function graph(ids, edges) {
  return {
    nodes: ids.map((id, i) => ({ id, lines: i, complexity: 2, group: 'src' })),
    edges: edges.map(([a, b], i) => ({ source: ids[a], target: ids[b], line: i + 1 })),
  }
}
test('review priority agrees with every NetworkX distance set', () => {
  for (const row of rankFiles(r, isTest)) {
    const count = Object.keys(bundle.impacts[row.id].distance).length
    assert.equal(row.reach, count - 1)
    assert.equal(row.score, count * row.complexity)
  }
})
test('nearest test witness is ordered from test to module, even with cycles', () => {
  const fixture = graph(
    ['test_a.py', 'a.py', 'b.py', 'c.py', 'app.test.ts', 'other.py'],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 2],
      [4, 2],
    ],
  )
  const ranked = rankFiles(fixture, isTest)
  const c = ranked.find((x) => x.id === 'c.py')
  assert.deepEqual(c.witnesses, ['app.test.ts', 'test_a.py'])
  assert.deepEqual(
    c.route.map((e) => e.line),
    [5, 3],
  )
  assert.equal(ranked.find((x) => x.id === 'other.py').route.length, 0)
})
test('cycle simulation matches all 12 historical reference graphs', () => {
  for (const frame of Object.values(bundle.frames)) {
    assert.deepEqual(
      experiment(frame.report, new Set()).cycles.sort(),
      frame.report.cycles.slice().sort(),
    )
  }
  const i = r.edges.findIndex(
    (e) => e.source === 'core/events.ts' && e.target === 'services/audit.ts',
  )
  assert.ok(i >= 0)
  assert.equal(experiment(r, new Set([i])).files, 0)
  assert.equal(experiment(r, new Set()).files, 2)
})
test('self loops, overlapping components, and disconnected files', () => {
  const a = graph(
    ['a', 'b', 'c', 'd', 'e'],
    [
      [0, 1],
      [1, 0],
      [1, 2],
      [2, 1],
      [3, 3],
    ],
  )
  assert.equal(experiment(a, new Set()).files, 4)
  assert.deepEqual(experiment(a, new Set([1])).cycles, [['b', 'c'], ['d']])
  assert.equal(experiment(a, new Set([1, 2, 4])).imports, 2)
})
test('matrix keeps direction and accounts for internal links and every edge', () => {
  const grid = matrix(r)
  assert.equal(
    [...grid.cells.values()].reduce((s, c) => s + c.edges.length, 0),
    r.edges.length,
  )
  const pair = grid.names.indexOf('ui') * grid.names.length + grid.names.indexOf('services')
  assert.equal(grid.cells.get(pair).edges.length, 1)
  const svg = matrixSvg('a <script> & "bad"', grid, 0, 0)
  assert.ok(svg.includes('&lt;script&gt;'))
  assert.ok(!svg.includes('<script>'))
})
test('treemap partitions the whole canvas without overlap including empty files', () => {
  const input = [...r.nodes, { id: 'empty', lines: 0 }]
  const boxes = tileFiles(input)
  assert.ok(Math.abs(boxes.reduce((s, b) => s + b.w * b.h, 0) - 10000) < 1e-6)
  for (const [i, b] of boxes.entries()) {
    assert.equal(b.id, input[i].id)
    assert.ok(b.w > 0 && b.h > 0)
    for (const a of boxes.slice(i + 1)) {
      assert.ok(
        a.x >= b.x + b.w - 1e-6 ||
          b.x >= a.x + a.w - 1e-6 ||
          a.y >= b.y + b.h - 1e-6 ||
          b.y >= a.y + a.h - 1e-6,
      )
    }
  }
})
test('activity bins use UTC and discard unknown dates', () => {
  const info = activity([
    { author: 'A', date: '2026-01-05T02:00:00+05:30' },
    { author: 'A', date: '2026-01-05T00:00:00Z' },
    { author: 'B', date: 'invalid' },
  ])
  assert.equal(info.grid[6][5].length, 1)
  assert.equal(info.grid[0][0].length, 1)
  assert.deepEqual(info.authors, [['A', 2]])
})
