import { tabs } from './navTabs'

/** Navigation du grand écran (≥ 1024 px), à la place de la barre d'onglets. `footer` : état et installation. */
function Sidebar({ current, onChange, footer = null }) {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col overflow-y-auto border-r border-white/8 bg-bg-card/60 px-3 py-6 lg:flex"
    >
      <p className="px-3 pb-5 text-[17px] font-bold tracking-[-0.01em] text-text-primary">Suivi de poids</p>
      <ul className="space-y-1">
        {tabs.map((tab, index) => {
          const active = current === tab.id
          return (
            <li key={tab.id}>
              <button
                type="button"
                onClick={() => onChange(tab.id)}
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={String(index + 1)}
                className={`press-button flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-accent ${
                  active ? 'bg-white/12 text-accent-text' : 'text-text-primary hover:bg-white/6'
                }`}
              >
                {tab.icon()}
                <span className="flex-1">{tab.label}</span>
                <kbd className="font-sans text-[12px] font-medium text-text-tertiary" aria-hidden="true">
                  {index + 1}
                </kbd>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="mt-auto space-y-3 pt-6">{footer}</div>
    </nav>
  )
}

export default Sidebar
