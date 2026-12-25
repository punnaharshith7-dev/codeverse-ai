import Editor, { loader } from '@monaco-editor/react'
import { useEffect, useRef } from 'react'
import type { editor } from 'monaco-editor'
import { Download, Save } from 'lucide-react'
import { download, FileNode, leaf } from '../lib/api'
if (typeof window !== 'undefined')
  loader.config({ paths: { vs: new URL('/vs', window.location.origin).href } })
export default function Source({
  file,
  text,
  update,
  line,
  save,
  dirty,
  logged,
  shared,
  revision,
}: {
  file: FileNode
  text: string
  update: (s: string) => void
  line: number
  save: () => void
  dirty: boolean
  shared?: boolean
  logged: boolean
  revision: number
}) {
  const ref = useRef<editor.IStandaloneCodeEditor | null>(null)
  function reveal() {
    const e = ref.current
    if (e) {
      e.setPosition({ lineNumber: line, column: 1 })
      e.revealLineInCenter(line)
    }
  }
  useEffect(reveal, [line, file.id, revision])
  return (
    <div className="editor">
      <div className="row">
        <span title={file.id}>
          {file.id}
          {dirty ? ' •' : ''}
        </span>
        <button
          title="Download source"
          aria-label="Download source"
          onClick={() => download(leaf(file.id), text)}
        >
          <Download size={16} />
        </button>
        {shared ? (
          <small>Read only</small>
        ) : logged ? (
          <button disabled={!dirty} onClick={save}>
            <Save size={15} /> Save &amp; analyze
          </button>
        ) : (
          <a href="#register">Sign up to save</a>
        )}
      </div>
      <div className="editorBody">
        <Editor
          key={file.id}
          theme="vs-dark"
          language={
            {
              js: 'javascript',
              ts: 'typescript',
              tsx: 'typescript',
              py: 'python',
              java: 'java',
              cpp: 'cpp',
            }[file.lang]
          }
          value={text}
          onChange={(v) => update(v ?? '')}
          loading={<p>Loading local editor…</p>}
          beforeMount={(m) => {
            m.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
              noSemanticValidation: true,
            })
            m.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
              noSemanticValidation: true,
            })
          }}
          onMount={(e) => {
            ref.current = e
            reveal()
          }}
          options={{
            readOnly: shared,
            fontSize: 13,
            lineHeight: 22,
            minimap: { enabled: false },
            automaticLayout: true,
            links: false,
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            padding: { top: 14 },
            unicodeHighlight: { ambiguousCharacters: true },
            renderWhitespace: 'selection',
          }}
        />
      </div>
      <small>
        {shared
          ? 'You have read access to this snapshot.'
          : 'Save all edited files as a new snapshot. Analysis reflects the last saved version.'}
      </small>
    </div>
  )
}
