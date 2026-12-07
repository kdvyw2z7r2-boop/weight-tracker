import { useId } from 'react'

/** Section des réglages : en-tête unique (13 px, secondaire) au-dessus d'une ou plusieurs cartes. */
function SettingsSection({ title, stagger, children, className = '' }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`animate-fade-up ${stagger ? `animate-stagger-${stagger}` : ''} ${className}`}>
      <h3 id={id} className="section-label mb-2 px-4">
        {title}
      </h3>
      {children}
    </section>
  )
}

/** Ligne de carte : libellé + détail à gauche, action à droite. */
export function SettingsRow({ title, detail, children, className = '' }) {
  return (
    <div className={`flex min-h-14 items-center justify-between gap-3 py-3 ${className}`}>
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-text-primary">{title}</p>
        {detail ? <p className="mt-0.5 text-[13px] leading-snug text-text-secondary">{detail}</p> : null}
      </div>
      {children}
    </div>
  )
}

export default SettingsSection
