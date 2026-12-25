import test from 'node:test'
import assert from 'node:assert/strict'
import { blocked, contrast, findText, isTest, markdown, visit } from '../lib/review.ts'
import data from '../preview/sample.json' with {type:'json'}
const {project:p,reference:base}=data

test('browser reachability matches the Python analyzer for every demo module',()=>{
 for(const n of p.report.nodes){
 const walk=visit(p.report,[n.id],true)
 assert.deepEqual(Object.fromEntries(walk.distance),data.impacts[n.id].distance)
 }
})
test('directional paths retain the source line for every hop',()=>{
 const edges=visit(p.report,['ui/cart.tsx']).pathTo('store/orders.ts')
 assert.equal(edges.length,2)
 assert.equal(edges[1].source,'api/routes.ts')
 assert.match(p.sources[edges[1].source].split('\n')[edges[1].line-1],/orders/)
 assert.equal(visit(p.report,['store/orders.ts']).pathTo('ui/cart.tsx'),null)
})
test('multiple roots deduplicate cycles and preserve shortest paths',()=>{
 const roots=['core/types.ts','core/events.ts']
 const walk=visit(p.report,roots,true)
 const expected=new Set(roots.flatMap(k=>Object.keys(data.impacts[k].distance)))
 assert.equal(walk.affected.length,expected.size-2)
 assert.equal(new Set(walk.affected).size,walk.affected.length)
 assert.equal(walk.pathTo('services/checkout.ts').length,1)
 assert.deepEqual(walk.pathTo(roots[0]),[])
})
test('folder boundaries respect directory separators',()=>{
 assert.equal(blocked(p.report,'ui','services').length,1)
 assert.equal(blocked(p.report,'u','services').length,0)
 assert.equal(blocked(p.report,'(root)','api').length,1)
})
test('the sample comparison includes new cycles, modified files and imports',()=>{
 const c=contrast(base,p)
 assert.deepEqual(c.added,['ui/activity.ts'])
 assert.deepEqual(c.modified,['main.ts','services/audit.ts'])
 assert.equal(c.newGroups.length,1)
 assert.equal(c.addedLinks.length,4)
 assert.equal(contrast(p,base).removedLinks.length,4)
 assert.equal(contrast(p,p).changed.length,0)
})
test('deleted dependencies still place old importers in the review list',()=>{
 const current={sources:{'a.ts':'same'},report:{edges:[],nodes:[],cycles:[]}}
 const older={sources:{...current.sources,'b.ts':''},report:{...current.report,edges:[{source:'a.ts',target:'b.ts',line:1}]}}
 assert.deepEqual(contrast(older,current).review,['a.ts'])
})
test('symbol and text search preserve line numbers and case sensitivity',()=>{
 const [hit]=findText(p,'PUBLISH',false,'Symbols')
 assert.equal(hit.path,'core/events.ts')
 assert.match(p.sources[hit.path].split('\n')[hit.line-1],/function publish/)
 assert.equal(findText(p,'PUBLISH',true,'Text').length,0)
 assert.ok(findText(p,'publish',true,'Text').length>1)
})
test('test candidate paths and Markdown review exclude source bodies',()=>{
 for(const id of ['test/app.ts','src/demo.test.tsx','__tests__/demo.js','run.spec.mjs'])assert.equal(isTest(id),true)
 assert.equal(isTest('src/latest.ts'),false)
 const report=markdown(p,data.quality,['core/types.ts'])
 assert.match(report,/ui\/activity.ts/)
 assert.ok(!report.includes('export function'))
})
