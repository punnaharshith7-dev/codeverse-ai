import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/space-grotesk/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@xyflow/react/dist/style.css'
import './globals.css'
export const metadata = {
  title: 'CODEVERSE — See Beyond the Code.',
  description:
    'Map repository dependencies in 3D, explore past revisions and simulate the impact of code changes.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
