import { tabs } from './navTabs'

function BottomNav({ current, onChange }) {
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] lg:hidden">
      <div className="liquid-glass glass-bar pointer-events-auto mx-auto grid h-16 w-full max-w-md grid-cols-5 gap-0.5 p-1">
        {tabs.map((tab) => {
          const active = current === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`press-button flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full ${
                active ? 'bg-white/12 text-accent-text' : 'text-text-primary'
              }`}
            >
              <span>{tab.icon()}</span>
              <span className="text-[10px] font-semibold">{tab.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export default BottomNav
