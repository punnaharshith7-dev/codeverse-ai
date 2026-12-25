'use client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useMemo, useEffect, useRef, useState } from 'react'
import { progress, ease } from '../lib/story'
import { supportsGL, useMotion } from './Common'

// All distances in the fragment shader are measured in event horizon radii.
const fragment = `
precision highp float;
uniform vec2 screen,center,burst;
uniform float age;
uniform float radius,time,scroll;
varying vec2 uv0;
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float gas(vec2 p){
 return .51*noise(p)+.27*noise(p*2.17)+.15*noise(p*5.46)+.07*noise(p*13.35);
}
float curve(float x,float w){return w*w/(x*x+w*w);}
void main(){
 vec2 v=(uv0*screen-center)/radius;
 vec2 delta=(uv0*screen-burst)/radius;
 float crest=length(delta)-age*3.;
 float strength=1.-smoothstep(.0,1.25,age);
 vec3 echo=vec3(.59,.36,1.)*(.55*curve(crest,.019)+.28*curve(crest,.095))*strength;
 v-=delta*.09*curve(crest,.14)*strength;
 vec2 p=mat2(.949,-.315,.315,.949)*v;
 if(scroll>=1.){
   float rad=length(p),an=atan(p.y,p.x);
   float shock=smoothstep(1.16,1.92,scroll)*(1.-smoothstep(2.1,2.94,scroll));
   float ring=mod(time*.64+1.32,3.15);
   float pulse=curve(rad-ring,.027)+.3*curve(rad-ring,.15)+.38*curve(rad-ring+.14,.012);
   float fade=exp(-.46*rad*rad);
   vec3 base=vec3(.013,.011,.033);
   vec3 accent=mix(vec3(.36,.085,1.),vec3(1.,.16,.32),shock);
   accent=mix(accent,vec3(.075,.55,1.),smoothstep(2.24,2.95,scroll)*(1.-smoothstep(3.,3.96,scroll)));
   vec3 glow=accent*(.21*fade+.05*exp(-rad*.54)+shock*(.69*pulse+.53*exp(-4.*rad*rad)));
   float portal=smoothstep(4.08,4.98,scroll);
   float rim=rad-1.40-.06*sin(an*3.+time*.86);
   float w=sin(an*11.-time*1.53+rim*12.);
   vec3 gate=vec3(.55,.19,1.)*(.52*curve(rim,.35)+.93*curve(rim+.035*w,.068))+vec3(.94,.86,1.)*curve(rim,.025);
   gate+=vec3(.9,.44,1.)*(.19+.15*w)*curve(rim-.18*sin(an*3.+time*.62),.045);
   gl_FragColor=vec4(base+echo+mix(glow,gate,portal),1.);
   return;
 }
 float r=length(p),a=atan(p.y,p.x);
 float t=time*.16;
 vec3 lilac=vec3(.36,.085,1.);
 vec3 light=vec3(.74,.53,1.);
 vec3 c=vec3(.009,.009,.023);
 float clouds=gas(p*.75+vec2(t*.07,0.));
 c+=vec3(.11,.032,.25)*exp(-.17*r*r)*(.4+clouds*1.5);
 c+=vec3(.058,.026,.16)*gas(p*2.+clouds*4.)*exp(-.23*r);
 float d=r-1.;
 float distort=gas(vec2(r*24.,a*2.-t)+clouds);
 float arc=.38+.64*abs(cos(a-.36));
 float bend=gas(vec2(45.*r,2.*a-t-r*4.));
 vec3 edge=lilac*(.72*curve(d,.27)+.65*curve(d,.081));
 edge+=light*(curve(d,.024)*1.7+curve(d+.012,.007)*1.4);
 edge+=vec3(.49,.22,1.)*curve(d-.09,.20)*(bend*bend*2.);
 edge+=light*curve(d-.07,.006)*.48;
 c+=edge*arc*(.84+.32*distort);
 c*=.035+.965*smoothstep(.950,1.,r);
 c+=vec3(.079,.024,.15)*pow(min(1.,r),6.)*step(r,1.);
 // A foreshortened disk. Its far side arcs around the central shadow.
 float x=p.x,y=p.y;
 float mid=-.125*exp(-x*x*.47);
 float Y=(y-mid)*5.9;
 float R=length(vec2(x,Y));
 float phase=atan(Y,x);
 float wind=phase-3.5*log(R+.5)+t*2.;
 float streak=gas(vec2(R*19.+sin(wind)*.45,wind*1.5));
 float filaments=noise(vec2(R*93.+sin(wind),wind*3.));
 float gate=smoothstep(1.02,1.44,R)*(1.-smoothstep(1.2,5.25,R));
 gate*=1.-smoothstep(.0,.29,y-mid)*(1.-smoothstep(.94,1.16,r));
 float shine=gate*(.44+streak*1.45+filaments*.35)*(.90+.32*cos(phase+2.7));
 float band=curve(y-mid,.028+.015*abs(x))*(.36+.64*smoothstep(.0,1.,abs(x)))*exp(-.12*x*x);
 float front=curve(y-mid+.21,.065)*exp(-.47*x*x);
 c+=lilac*(shine*.85+curve(y-mid,.28)*exp(-.17*x*x)*.66);
 c+=light*pow(max(shine,0.),2.6)*.32;
 c+=vec3(.86,.68,1.)*(band*1.3+front*.42);
 c+=lilac*curve(y-mid,.009)*exp(-.16*x*x);
 c+=vec3(.46,.18,.95)*curve(y-mid,.15)*exp(-.22*x*x)*clouds;
 c+=light*curve(R-1.55,.018)*step(Y,0.)*.42;
 c+=vec3(.16,.055,.42)*curve(length(p*vec2(.65,2.4))-1.75,.018)*.22;
 float f=clamp(scroll,0.,1.);
 c=mix(c,vec3(.014,.011,.035)+lilac*exp(-r*r*.5)*.23,f);
 c+=lilac*curve(r-mod(time*.68,3.8),.035)*.68*smoothstep(1.25,1.98,scroll)*(1.-smoothstep(2.1,2.9,scroll));
 c+=(hash(gl_FragCoord.xy)-.5)*.028;
 gl_FragColor=vec4(c+echo,1.);
}`
const vertex = `varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
function randomGenerator() {
  let seed = 861
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function Cloud({ motion, still }: { motion: boolean; still: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  const setDpr = useThree((s) => s.setDpr)
  const frames = useRef({ elapsed: 0, count: 0, adjusted: false })
  useEffect(() => {
    if (!motion) {
      window.addEventListener('scroll', invalidateFrame, { passive: true })
      return () => window.removeEventListener('scroll', invalidateFrame)
    }
    function invalidateFrame() {
      invalidate()
    }
  }, [motion, invalidate])
  const data = useMemo(() => {
    const random = randomGenerator()
    const positions = [],
      sizes = [],
      kind = [],
      targets = [],
      lines: number[] = []
    const nodes = Array.from({ length: 54 }, (_, i) => {
      const a = i * 2.4,
        r = Math.sqrt(i) * 0.316
      return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a) * 0.84, (random() - 0.5) * 2)
    })
    nodes.forEach((p, i) => {
      if (!i) return
      const close = nodes.slice(0, i).sort((a, b) => p.distanceTo(a) - p.distanceTo(b))
      for (const q of close.slice(0, 3)) lines.push(...p.toArray(), ...q.toArray())
    })
    for (let i = 0; i < 26000; i++) {
      const s = random(),
        a = random() * Math.PI * 2,
        k = i < 54 ? 2 : i < 2700 ? 0 : 1
      const r = 1.12 + Math.pow(s, 1.85) * 3.14
      const x = k === 0 ? (random() - 0.5) * 15 : r * Math.cos(a)
      const y = k === 0 ? (random() - 0.5) * 9 : (random() - 0.5) * (0.045 + 0.53 * s) * random()
      const z = k === 0 ? -3 : r * Math.sin(a)
      positions.push(x, y, z)
      sizes.push(
        k === 2
          ? 11 + random() * 19
          : k === 0
            ? 0.6 + Math.pow(random(), 6) * 4
            : 0.6 + random() * 1.65,
      )
      kind.push(k)
      const n = nodes[i % 54],
        j = k === 2 ? 0 : Math.pow(random(), 2) * 0.48
      targets.push(
        n.x + j * (random() - 0.5),
        n.y + j * (random() - 0.5),
        n.z + j * (random() - 0.5),
      )
    }
    return {
      positions: new Float32Array(positions),
      sizes: new Float32Array(sizes),
      kind: new Float32Array(kind),
      targets: new Float32Array(targets),
      lines: new Float32Array(lines),
    }
  }, [])
  const uniforms = useMemo(
    () => ({
      screen: { value: new THREE.Vector2() },
      center: { value: new THREE.Vector2() },
      cursor: { value: new THREE.Vector2(-10000, -10000) },
      burst: { value: new THREE.Vector2() },
      age: { value: 5 },
      radius: { value: 1 },
      time: { value: 0 },
      scroll: { value: 0 },
    }),
    [],
  )
  const planeMat = useRef<THREE.ShaderMaterial>(null),
    pointMat = useRef<THREE.ShaderMaterial>(null)
  const lineMat = useRef<THREE.ShaderMaterial>(null)
  const pointer = useRef([0, 0])
  useEffect(() => {
    const away = () => {
      uniforms.cursor.value.set(-10000, -10000)
      pointer.current = [0, 0]
    }
    if (!motion) {
      away()
      uniforms.age.value = 5
      return
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      pointer.current = [e.clientX / innerWidth - 0.5, 0.5 - e.clientY / innerHeight]
      uniforms.cursor.value.set(e.clientX, innerHeight - e.clientY)
    }
    const pulse = (e: PointerEvent) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        e.target.closest('button,a,dialog,input,nav')
      )
        return
      uniforms.burst.value.set(e.clientX, innerHeight - e.clientY)
      uniforms.age.value = 0
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', pulse)
    document.addEventListener('pointerleave', away)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', pulse)
      document.removeEventListener('pointerleave', away)
    }
  }, [motion, uniforms])
  useFrame(({ size: { width: w, height: h }, clock }, dt) => {
    const perf = frames.current
    if (motion && !perf.adjusted && dt > 0) {
      perf.elapsed += dt
      perf.count++
      if (perf.count >= 15) {
        if (perf.elapsed > 0.72) setDpr(0.75)
        perf.adjusted = true
      }
    }
    const scroll = still ? 0 : progress()
    const l = motion ? 1 - Math.exp(-dt * 7) : 1
    uniforms.scroll.value += (scroll - uniforms.scroll.value) * l
    const s = uniforms.scroll.value
    const landscape = h <= 560 && w > h
    const mobile = w < 780 && !landscape
    uniforms.age.value = Math.min(5, uniforms.age.value + Math.min(dt, 0.08))
    uniforms.screen.value.set(w, h)
    const u = uniforms.center.value
    const segment = Math.min(4, Math.floor(s))
    const k = ease((s - segment - 0.16) / 0.68)
    const cx = [0.716, 0.284, 0.716, 0.284, 0.716, 0.716]
    const x =
      w * (mobile ? 0.5 : cx[segment] * (1 - k) + cx[segment + 1] * k) +
      (motion ? pointer.current[0] * 37 : 0)
    const y = h * (mobile ? 0.297 : landscape ? 0.47 : 0.5) + (motion ? pointer.current[1] * 32 : 0)
    u.set(x, y)
    const zoom = 1 + Math.pow(Math.sin(k * Math.PI), 2) * (segment === 0 ? 1.65 : 0.55)
    const r = mobile ? Math.min(w * 0.238, h * 0.14) : Math.min(w * 0.121, h * 0.208)
    uniforms.radius.value = r * zoom * (1 - 0.22 * ease(s))
    uniforms.time.value = motion ? clock.elapsedTime : 0
    for (const ref of [planeMat, pointMat, lineMat])
      if (ref.current) ref.current.uniforms = uniforms
  })
  // One persistent GPU buffer interpolates from the disk into five spatial forms.
  const pointVertex = `
 uniform float time,radius,scroll,age;uniform vec2 center,screen,burst,cursor;
 attribute float size,kind;attribute vec3 target;varying float alpha,k; varying vec3 tint;
 vec2 project(vec3 p){
 float a=scroll*.63+time*.045; a=mix(a,.28*sin(time*.5),smoothstep(2.2,3.,scroll)*(1.-smoothstep(3.,3.9,scroll)));
 p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
 return p.xy*6./(6.-p.z);
 }
 void main(){
 float f=smoothstep(.15,1.,scroll);k=kind;
 float a=time*.056/(.3+length(position))+.02;
 vec3 p=position;
 p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
 vec2 v=mat2(.949,.315,-.315,.949)*vec2(p.x,p.y-.164*p.z-.115);
 float id=float(gl_VertexID);
 float z=fract(id*.61803399);
 float part=fract(id*.000733);
 float spread=fract(id*.074135);
 float angle=part*10.8+time*.55;
 float signX=mod(id,2.)*2.-1.;
 float bridge=step(.80,z);
 float hx=mix(signX,2.*spread-1.,bridge);
 float H=(mix(part,floor(part*30.)/30.,bridge)-.5)*3.75;
 float A=mix(angle,floor(part*30.)/30.*10.8+time*.55,bridge);
 vec3 helix=vec3(hx*cos(A),H,hx*sin(A))+.078*vec3(sin(id*47.),sin(id*4.),sin(id));
 helix.xy=mat2(.866,-.5,.5,.866)*helix.xy;
 vec3 cube=vec3((part-.5)*2.,floor(spread*5.)*.5-1.,signX);
 if(z>.3333) cube=cube.yzx;
 if(z>.6666) cube=cube.yzx;
 if(mod(floor(id/3.),2.)==0.)cube=cube.xzy;
 cube*=1.31+.014*sin(id*47.);
 cube.yz=mat2(.9,-.436,.436,.9)*cube.yz;
 cube.xz=mat2(.8,.6,-.6,.8)*cube.xz;
 float a2=spread*6.2831853+time*.23;
 float R=1.40+.06*sin(a2*3.+time*.17)+pow(z,2.)*.64*sin(part*15.+a2*5.-time);
 vec2 portal=vec2(cos(a2),sin(a2))*R;
 float DNA=smoothstep(2.08,2.94,scroll);
 float box=smoothstep(3.1,3.92,scroll);
 float end=smoothstep(4.11,4.95,scroll);
 float shock=smoothstep(1.15,1.96,scroll)*(1.-DNA);
 float swell=sin(length(target)*6.6-time*5.)*.068*shock;
 vec3 cloud=mix(target*(1.+swell),helix,DNA);
 vec2 q=mix(v,project(mix(cloud,cube,box)),f);
 q=mix(q,portal,end);
 tint=mix(vec3(.46,.23,1.),vec3(1.,.24,.36),shock);
 tint=mix(tint,vec3(.1,.74,1.),DNA*(1.-box));
 if(kind==0.)tint=vec3(.55,.41,1.);

 if(kind==0.)q=position.xy;
 vec2 d=q-(cursor-center)/radius;
 float pull=exp(-7.*dot(d,d));
 vec2 diff=q-(burst-center)/radius;
 float front=length(diff)-age*3.;
 float wave=exp(-42.*front*front)*(1.-smoothstep(.0,1.25,age));
 q+=d*.48*pull+diff*.09*wave;
 tint+=vec3(.75,.56,1.)*(pull+wave);
 vec2 clip=(center+q*radius)/screen*2.-1.;
 gl_Position=vec4(clip,0.,1.);
 alpha=.25+.62*pow(abs(sin(position.x*167.+time*.4)),2.);
 if(kind==1.)alpha*=mix(smoothstep(1.,1.18,length(v))+.12,.46,f)*(1.-smoothstep(2.,4.3,length(p))*(1.-f));
 if(kind==2.)alpha=f*(1.-.7*DNA);
 if(kind==1.)alpha*=1.+.78*DNA;
 if(kind==1.&&box>.1)alpha*=.68+.54*sin(5.*cube.y+time*2.);

 gl_PointSize=(1.+.75*pull+.94*wave)*size*(kind==2.?1.:1.3+DNA*.53);
 }`
  return (
    <>
      <mesh frustumCulled={false} renderOrder={-10}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          ref={planeMat}
          uniforms={uniforms}
          vertexShader={vertex}
          fragmentShader={fragment}
          depthWrite={false}
          depthTest={false}
        />
      </mesh>
      <points frustumCulled={false}>
        <bufferGeometry>
          {(
            [
              ['position', data.positions, 3],
              ['size', data.sizes, 1],
              ['kind', data.kind, 1],
              ['target', data.targets, 3],
            ] as const
          ).map(([key, arr, len]) => (
            <bufferAttribute key={key} attach={'attributes-' + key} args={[arr, len]} />
          ))}
        </bufferGeometry>
        <shaderMaterial
          ref={pointMat}
          uniforms={uniforms}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          vertexShader={pointVertex}
          fragmentShader={`varying float alpha,k;varying vec3 tint;void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-5.*r*r);vec3 c=mix(tint,vec3(1.,.95,1.),g);gl_FragColor=vec4(c,alpha*(g+step(r,.21)*.75));}`}
        />
      </points>
      <lineSegments frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[data.lines, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={lineMat}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={
            `uniform float time,radius,scroll;uniform vec2 center,screen;` +
            pointVertex.slice(
              pointVertex.indexOf('vec2 project'),
              pointVertex.indexOf('void main'),
            ) +
            `void main(){ gl_Position=vec4((center+project(position)*radius)/screen*2.-1.,0.,1.);}`
          }
          fragmentShader={`uniform float scroll;void main(){gl_FragColor=vec4(mix(vec3(.59,.39,1.),vec3(1.,.29,.53),smoothstep(1.1,1.9,scroll)),smoothstep(.5,1.,scroll)*(1.-smoothstep(2.,2.48,scroll))*.60);}`}
        />
      </lineSegments>
    </>
  )
}
export default function Cosmos({ still = false }: { still?: boolean }) {
  const [active, set] = useState(false),
    motion = useMotion()
  useEffect(() => set(supportsGL()), [])
  return (
    <div className={'cosmos ' + (still ? 'still' : '')} aria-hidden="true">
      <div className="fallback">
        <i />
      </div>
      {active && (
        <Canvas
          frameloop={motion ? 'always' : 'demand'}
          gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
          camera={{ position: [0, 0, 8] }}
          dpr={[0.7, 1.25]}
        >
          <Cloud motion={motion} still={still} />
        </Canvas>
      )}
    </div>
  )
}
