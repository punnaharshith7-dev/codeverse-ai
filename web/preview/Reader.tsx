import React from 'react'
export default function Reader({
  text,
  file,
  line,
}: {
  text: string
  file: { id: string }
  line: number
}) {
  return (
    <div className="editor">
      <div className="row">{file.id} · Read-only preview</div>
      <pre style={{ overflow: 'auto', padding: 16, font: '13px/1.8 monospace' }}>
        {text.split('\n').map((t, i) => (
          <div style={{ color: i + 1 === line ? '#c9aaff' : '#ddd' }} key={i}>
            {i + 1} {t}
          </div>
        ))}
      </pre>
    </div>
  )
}
