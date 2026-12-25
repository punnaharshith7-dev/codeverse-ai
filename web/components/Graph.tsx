import { useMemo, useRef, useEffect, useState } from 'react'
import * as T from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  ReactFlow,
  Controls,
  Background,
  MarkerType,
  Position,
  ReactFlowProvider,
  useReactFlow,
  useNodesState,
  type Node,
} from '@xyflow/react'
import { Focus, Minus, Plus } from 'lucide-react'
import { FileNode, Report, Impact, architecture, leaf } from '../lib/api'
import { direction } from './space/paths'
import { supportsGL, useMotion } from './Common'

type Props = {
  report: Report
  visible: FileNode[]
  selected: FileNode
  pick: (id: string) => void
  impact?: Impact
  mode: string
}
function color(n: FileNode, p: Props) {
  if (n.id === p.selected.id) return '#e5d6ff'
  if (p.impact) {
    const d = p.impact.distance[n.id]
    return d === 1 ? '#ff966b' : d ? '#ff538e' : '#3b3a57'
  }
  if (!n.cycle && n.lang === 'py') return '#ffce61'
  if (!n.cycle && n.lang === 'java') return '#ff8f6b'
  if (!n.cycle && n.lang === 'cpp') return '#85e897'
  return n.cycle
    ? '#ff769f'
    : n.lang === 'tsx'
      ? '#5ce6d3'
      : n.lang === 'ts'
        ? '#9260ff'
        : '#62aaff'
}
function Network2D(p: Props) {
  const { report, visible, selected, pick } = p
  const motion = useMotion()
  const arch = p.mode === 'Architecture'
  const { fitView } = useReactFlow()
  const layout = useMemo(() => {
    const groups = architecture(report)
    const ids = new Set(visible.map((n) => n.id))
    const files = arch
      ? groups.groups.map((g, i) => ({
          id: g,
          tier: Math.floor(i / Math.ceil(Math.sqrt(groups.groups.length))),
          title: g,
          caption: report.nodes.filter((n) => n.group === g).length + ' files',
        }))
      : visible.map((n) => ({ id: n.id, tier: n.tier, title: leaf(n.id), caption: n.group }))
    const map = new Map(files.map((n, i) => [n.id, 'n' + i]))
    const counts = new Map<number, number>(),
      sums = new Map<number, number>()
    for (const n of files) sums.set(n.tier, (sums.get(n.tier) || 0) + 1)
    const nodes: Node[] = files.map((n) => {
      const i = counts.get(n.tier) || 0
      counts.set(n.tier, i + 1)
      return {
        id: map.get(n.id)!,
        data: {
          path: n.id,
          label: (
            <div title={n.id} className="flowTitle">
              {n.title}
              <small>{n.caption}</small>
            </div>
          ),
        },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        position: { x: n.tier * 265, y: (i - ((sums.get(n.tier) || 1) - 1) / 2) * 110 },
      }
    })
    const links = arch
      ? groups.links
      : report.edges.filter((e) => ids.has(e.source) && ids.has(e.target))
    const edges = links.map((e, i) => ({
      id: 'e' + i,
      source: map.get(e.source)!,
      target: map.get(e.target)!,
      label: 'count' in e ? String(e.count) : undefined,
      style: { stroke: '#8e68de', strokeWidth: 1.55 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#b388ff' },
    }))
    return { nodes, edges }
  }, [report, visible, arch])
  const [nodes, setNodes, onNodesChange] = useNodesState(layout.nodes)
  useEffect(() => {
    setNodes(layout.nodes)
    const id = setTimeout(
      () =>
        fitView({
          padding: 0.2,
          duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 200,
          maxZoom: 1.2,
        }),
      80,
    )
    return () => clearTimeout(id)
  }, [layout, setNodes, fitView])
  const activeId = layout.nodes.find(
    (n) => n.data.path === (arch ? selected.group : selected.id),
  )?.id
  const edges = useMemo(() => {
    let count = 0
    return layout.edges.map((e) =>
      e.source === activeId || e.target === activeId
        ? {
            ...e,
            animated: motion && count++ < 120,
            style: { stroke: '#d3b5ff', strokeWidth: 2.2 },
          }
        : e,
    )
  }, [layout, activeId, motion])
  const byPath = new Map(visible.map((n) => [n.id, n]))
  return (
    <ReactFlow
      colorMode="dark"
      nodes={nodes.map((node) => {
        const path = String(node.data.path),
          file = byPath.get(path)
        const active = path === (arch ? selected.group : selected.id)
        const tint = file ? color(file, p) : '#9d79fc'
        return {
          ...node,
          style: {
            width: 185,
            color: '#fff',
            background: active ? '#472589' : '#16132a',
            border: '1px solid ' + tint,
            borderRadius: 12,
            boxShadow: active ? '0 0 30px #9c61ff66' : '',
          },
        }
      })}
      edges={edges}
      fitView
      minZoom={0.015}
      maxZoom={2.5}
      onNodesChange={onNodesChange}
      onNodeClick={(_, n) => {
        const path = String(n.data.path)
        pick(arch ? report.nodes.find((f) => f.group === path)!.id : path)
      }}
      nodesConnectable={false}
      deleteKeyCode={null}
      onlyRenderVisibleElements
    >
      <Background gap={26} color="#423861" />
      <Controls showInteractive={false} />
    </ReactFlow>
  )
}
function nodeRadius(n: FileNode) {
  return 0.1 + Math.min(0.23, Math.sqrt(n.incoming + n.outgoing) * 0.039)
}
function spriteTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'white')
  g.addColorStop(0.24, '#ffffff80')
  g.addColorStop(0.58, '#ffffff1d')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
function nameTexture(s: string) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 80
  const ctx = c.getContext('2d')!
  ctx.font = '500 34px monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f6f2ff'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 8
  ctx.fillText(s.length > 22 ? '…' + s.slice(-21) : s, 256, 52)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}
function Label({ name, y }: { name: string; y: number }) {
  const tex = useMemo(() => nameTexture(name), [name])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <sprite position={[0, y, 0]} scale={[2.65, 0.414, 1]}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  )
}
function Wave({ node, motion }: { node: FileNode; motion: boolean }) {
  const ref = useRef<T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>>(null!)
  const time = useRef(0)
  useFrame((_, dt) => {
    time.current += dt
    const t = motion ? (time.current % 3) / 3 : 0.14
    ref.current.scale.setScalar(0.2 + 10 * t)
    ref.current.material.opacity = (1 - t) * 0.24
  })
  return (
    <mesh position={node.xyz} ref={ref}>
      <sphereGeometry args={[1, 32, 18]} />
      <meshBasicMaterial wireframe transparent color="#ff6299" depthWrite={false} />
    </mesh>
  )
}
// One draw call for all pulses. The CPU only uploads endpoints when the graph changes.
function Packets({ from, to, impact }: { from: Float32Array; to: Float32Array; impact: boolean }) {
  const uniforms = useMemo(
    () => ({ time: { value: 0 }, tint: { value: new T.Color(impact ? '#ff7e96' : '#b896ff') } }),
    [impact],
  )
  useFrame((_, dt) => {
    uniforms.time.value += Math.min(dt, 0.08)
  })
  return (
    <points frustumCulled={false} raycast={() => {}}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[from, 3]} />
        <bufferAttribute attach="attributes-destination" args={[to, 3]} />
      </bufferGeometry>
      <shaderMaterial
        transparent
        depthWrite={false}
        blending={T.AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`
 attribute vec3 destination;
 uniform float time;
 void main(){
   float t=fract(time*.51+dot(position,vec3(.33,.13,.41)));
   vec4 point=modelViewMatrix*vec4(mix(position,destination,t),1.);
   gl_Position=projectionMatrix*point;
   gl_PointSize=clamp(165./max(.1,-point.z),5.,25.);
 }`}
        fragmentShader={`
 uniform vec3 tint;
 void main(){
    float x=length(gl_PointCoord-.5);
    gl_FragColor=vec4(tint+vec3(exp(-125.*x*x)),exp(-19.*x*x));
 }`}
      />
    </points>
  )
}
function Beacon({ r, motion }: { r: number; motion: boolean }) {
  const pivot = useRef<T.Group>(null!)
  useFrame((_, dt) => {
    if (motion) pivot.current.rotation.z += dt * 1.25
  })
  return (
    <group rotation={[0.32, 0.28, 0]} ref={pivot}>
      <mesh>
        <torusGeometry args={[r * 1.7, 0.012, 8, 64]} />
        <meshBasicMaterial color="#efe1ff" />
      </mesh>
      <mesh position={[r * 1.7, 0, 0]}>
        <sphereGeometry args={[0.032, 10, 8]} />
        <meshBasicMaterial color="white" />
      </mesh>
    </group>
  )
}
function Universe({
  p,
  operation,
  hover,
}: {
  p: Props
  operation: { type: string }
  hover: (s: string) => void
}) {
  const { camera, gl, size } = useThree()
  const motion = useMotion()
  const controls = useMemo(() => new OrbitControls(camera), [camera])
  const target = useRef(new T.Vector3()),
    travel = useRef(false)
  const zoom = useRef(1)
  const glow = useMemo(spriteTexture, [])
  useEffect(() => () => glow.dispose(), [glow])
  useEffect(() => {
    controls.connect(gl.domElement)
    controls.minDistance = 1
    controls.maxDistance = 44
    controls.enableDamping = motion
    controls.autoRotateSpeed = 0.4
    const cancel = () => {
      travel.current = false
      zoom.current = 1
    }
    controls.addEventListener('start', cancel)
    return () => {
      controls.removeEventListener('start', cancel)
      controls.dispose()
    }
  }, [controls, motion, gl])
  useEffect(() => {
    const action = operation.type
    travel.current = false
    if (action === '+' || action === '-') {
      zoom.current = action === '+' ? 0.74 : 1.35
      return
    }
    target.current.set(0, 0, 0)
    if (action === 'focus') target.current.set(...p.selected.xyz)
    travel.current = true
  }, [operation, p.selected, size.width, size.height])
  useFrame((_, dt) => {
    const k = motion ? 1 - Math.exp(-5 * dt) : 1
    if (travel.current) {
      const shift = target.current.clone().sub(controls.target).multiplyScalar(k)
      controls.target.add(shift)
      camera.position.add(shift)
      const goal =
        operation.type === 'focus' ? 6.8 : Math.max(12.6, (12.6 * size.height) / size.width)
      const offset = camera.position.clone().sub(controls.target)
      camera.position
        .copy(controls.target)
        .add(offset.setLength(T.MathUtils.lerp(offset.length(), goal, k)))
      if (shift.length() < 0.001 && Math.abs(offset.length() - goal) < 0.01) travel.current = false
    }
    if (zoom.current !== 1) {
      const z = 1 + (zoom.current - 1) * k
      const off = camera.position.clone().sub(controls.target)
      camera.position.copy(controls.target).addScaledVector(off, z)
      zoom.current /= z
      if (Math.abs(zoom.current - 1) < 0.002) zoom.current = 1
    }
    controls.autoRotate = motion && !travel.current && operation.type === 'reset' && !p.impact
    controls.update(dt)
  })
  const stars = useMemo(
    () => Float32Array.from({ length: 4800 }, () => Math.random() * 64 - 32),
    [],
  )
  const lines = useMemo(() => {
    const index = new Map(p.visible.map((n) => [n.id, n])),
      coords: number[] = [],
      colors: number[] = [],
      from: number[] = [],
      to: number[] = []
    for (const e of p.report.edges) {
      const a = index.get(e.source),
        b = index.get(e.target)
      if (!a || !b) continue
      const affected = p.impact && e.source in p.impact.distance && e.target in p.impact.distance
      const near = a.id === p.selected.id || b.id === p.selected.id
      const flow = direction(a.id, b.id, p.selected.id, p.impact?.distance)
      if (from.length < 3600 && flow) {
        from.push(...(flow < 0 ? b : a).xyz)
        to.push(...(flow < 0 ? a : b).xyz)
      }
      const c = new T.Color(affected ? '#ff719a' : near ? '#bd93ff' : '#6442ab')
      coords.push(...a.xyz, ...b.xyz)
      colors.push(...c.toArray(), ...c.toArray())
    }
    return [
      new Float32Array(coords),
      new Float32Array(colors),
      new Float32Array(from),
      new Float32Array(to),
    ]
  }, [p.visible, p.report, p.selected, p.impact])
  return (
    <>
      <ambientLight intensity={1.4} />
      <pointLight position={[4, 7, 9]} intensity={180} color="#fff3ff" />
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#c9bdff" size={0.036} transparent opacity={0.64} />
      </points>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[lines[0], 3]} />
          <bufferAttribute attach="attributes-color" args={[lines[1], 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={0.9} blending={T.AdditiveBlending} />
      </lineSegments>
      {motion && lines[2].length > 0 && (
        <Packets from={lines[2]} to={lines[3]} impact={!!p.impact} />
      )}
      {p.impact && <Wave key={p.selected.id} node={p.selected} motion={motion} />}
      {p.visible.map((n) => {
        const r = nodeRadius(n),
          c = color(n, p),
          active = n.id === p.selected.id
        return (
          <group position={n.xyz} key={n.id}>
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation()
                hover(n.id)
              }}
              onPointerOut={() => hover('')}
              onClick={(e) => {
                e.stopPropagation()
                p.pick(n.id)
              }}
            >
              <sphereGeometry args={[r, 18, 14]} />
              <meshStandardMaterial
                color={c}
                emissive={c}
                emissiveIntensity={active ? 1.5 : 0.55}
                roughness={0.25}
              />
            </mesh>
            <sprite scale={[r * 7, r * 7, 1]}>
              <spriteMaterial
                map={glow}
                color={c}
                opacity={active ? 1 : 0.7}
                blending={T.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
            {active && <Beacon r={r} motion={motion} />}
            {(active || p.visible.length < 24) && <Label name={leaf(n.id)} y={-r - 0.19} />}
          </group>
        )
      })}
    </>
  )
}
export default function Graph(p: Props) {
  const [operation, set] = useState({ type: 'reset' }),
    [title, hover] = useState(''),
    [gl] = useState(supportsGL)
  useEffect(() => {
    if (p.impact) set({ type: 'focus' })
  }, [p.impact])
  if (!p.visible.length && p.mode !== 'Architecture')
    return <div className="empty">No files match your filters.</div>
  if (!gl || p.mode !== '3D')
    return (
      <ReactFlowProvider>
        <Network2D {...p} />
        {!gl && p.mode === '3D' && <div className="tip">WebGL unavailable · 2D fallback</div>}
      </ReactFlowProvider>
    )
  return (
    <>
      <Canvas
        camera={{ position: [0, 1, 14], fov: 48, near: 0.02, far: 150 }}
        dpr={[1, 1.6]}
        gl={{ antialias: true }}
        style={{ cursor: title ? 'pointer' : 'grab' }}
        onDoubleClick={() => set({ type: 'focus' })}
      >
        <Universe p={p} operation={operation} hover={hover} />
      </Canvas>
      <div className="cam">
        {[
          ['+', Plus, 'Zoom in'],
          ['-', Minus, 'Zoom out'],
          ['focus', Focus, 'Focus selected file'],
        ].map(([k, Icon, label]) => (
          <button
            key={String(k)}
            title={String(label)}
            aria-label={String(label)}
            onClick={() => set({ type: String(k) })}
          >
            <Icon size={17} />
          </button>
        ))}
        <button onClick={() => set({ type: 'reset' })}>Fit</button>
      </div>
      {title && <span className="tip">{title}</span>}
    </>
  )
}
