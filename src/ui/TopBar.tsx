import type { ReactNode } from 'react'

/** Top bar of every inner screen: big back button, kicker and title, optional extra on the right */
export function TopBar({ onBack, kicker, title, extra }: { onBack: () => void; kicker?: string; title: string; extra?: ReactNode }) {
  return (
    <div className="topbar">
      <button className="back" onClick={onBack} aria-label="Назад">‹</button>
      <div className="topbar-text">
        {kicker && <div className="topbar-k mono">{kicker}</div>}
        <div className="topbar-t">{title}</div>
      </div>
      {extra}
    </div>
  )
}
