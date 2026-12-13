import { Clock, Compass, Home, PhoneCall, Settings } from 'lucide-react';
import type { NavTab } from '../types/vision';

interface NavigationProps {
  activeTab: NavTab;
  historyCount: number;
  onSelectTab: (tab: NavTab) => void;
  onOpenEmergency: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: NavTab;
  label: string;
  Icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'explore', label: 'Explore', Icon: Compass },
  { id: 'history', label: 'History', Icon: Clock },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export function TopHeader({
  activeTab,
  onSelectTab,
  onOpenEmergency,
}: NavigationProps) {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-800/90 bg-[#0E1116]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-teal-300 transition-colors"
        >
          VisionMate AI
        </button>

        {/* Zone 2: Clean desktop navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-semibold"
        >
          {NAV_ITEMS.map(({ id, label }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-teal-400 text-teal-300'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary contextual header action (Emergency) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenEmergency}
            aria-label="Open Emergency Assistance"
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/60 px-3.5 py-2 text-xs sm:text-sm font-bold text-rose-100 hover:bg-rose-900/70 transition-colors whitespace-nowrap shrink-0"
          >
            <PhoneCall className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            <span>Emergency</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function BottomNavigation({
  activeTab,
  historyCount,
  onSelectTab,
}: Omit<NavigationProps, 'onOpenEmergency'>) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#0E1116]/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-4 h-16">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              aria-label={
                id === 'history' && historyCount > 0
                  ? `${label} (${historyCount} saved)`
                  : label
              }
              onClick={() => onSelectTab(id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-teal-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
