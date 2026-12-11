// Lesson text: paragraphs, **bold** and `code`.
import type { ReactNode } from 'react'

function inline(s: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const t = m[0]
    out.push(t.startsWith('**') ? <b key={k++}>{t.slice(2, -2)}</b> : <code key={k++}>{t.slice(1, -1)}</code>)
    last = m.index + t.length
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}

function para(p: string, i: number) {
  return <p key={i}>{p.split('\n').map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>
}

/** ```code blocks``` are kept as they are, the rest splits into paragraphs */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/```\n?([\s\S]*?)\n?```/)
  const out: ReactNode[] = []
  parts.forEach((part, n) => {
    if (n % 2 === 1) out.push(<pre key={`c${n}`} className="prose-code">{part}</pre>)
    else part.split(/\n\n+/).filter(p => p.trim()).forEach((p, i) => out.push(para(p.replace(/^\n+|\n+$/g, ''), n * 1000 + i)))
  })
  return <div className="prose">{out}</div>
}
