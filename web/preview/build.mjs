import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
const js = await build({
  entryPoints: ['preview/main.tsx'],
  write: false,
  bundle: true,
  jsx: 'automatic',
  format: 'iife',
  target: 'es2022',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'local',
      setup(b) {
        b.onResolve({ filter: /next\/dynamic$/ }, () => ({ path: 'dynamic', namespace: 'shim' }))
        b.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
          contents: 'import {lazy} from "react";export default lazy',
          resolveDir: process.cwd(),
        }))
        b.onResolve({ filter: /\.\.\/lib\/api$/ }, (a) =>
          a.importer.includes('preview') ? undefined : { path: resolve('preview/offline.ts') },
        )
        b.onResolve({ filter: /^\.\/Source$/ }, () => ({ path: resolve('preview/Reader.tsx') }))
      },
    },
  ],
})
let css = (
  await postcss([tailwind()]).process(read('app/globals.css', 'utf8'), {
    from: resolve('app/globals.css'),
  })
).css
for (const [family, path] of [
  ['Inter Variable', '@fontsource-variable/inter/files/inter-latin-wght-normal'],
  [
    'Space Grotesk Variable',
    '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal',
  ],
  ['IBM Plex Mono', '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal'],
]) {
  css +=
    '@font-face{font-family:"' +
    family +
    '";font-weight:100 900;src:url(data:font/woff2;base64,' +
    read('node_modules/' + path + '.woff2').toString('base64') +
    ')}'
}
const licenses = [
  '@fontsource-variable/inter',
  '@fontsource-variable/space-grotesk',
  '@fontsource/ibm-plex-mono',
  'three', 'diff',
  'react',
  'react-dom',
  '@react-three/fiber',
  '@xyflow/react',
  'lucide-react',
  'gsap',
]
  .map((pkg) => {
    for (const f of ['LICENSE', 'LICENSE.md', 'LICENSE.txt'])
      try {
        return read('node_modules/' + pkg + '/' + f, 'utf8')
      } catch {}
    return ''
  })
  .join('\n')
write(
  process.argv[2] || 'Codeverse-Preview.html',
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>CODEVERSE · Offline preview</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
    read('node_modules/@xyflow/react/dist/style.css', 'utf8') +
    css +
    '</style><div id="root"></div><script>' +
    js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script><!--' +
    licenses.replace(/--/g, '- -') +
    '--></html>',
)
