import { Routes, Route, NavLink, useLocation } from 'react-router-dom';
import { useState } from 'react';
import LiveScore from './components/LiveScore';
import Heatmap from './components/Heatmap';
import DeepWorkRamp from './components/DeepWorkRamp';
import FocusDebt from './components/FocusDebt';
import DailyHabits from './components/DailyHabits';
import FocusRoom from './components/FocusRoom';

/* ─── Icon SVGs ─── */
const DashboardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
  </svg>
);
const HabitsIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);
const RoomIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const navItems = [
  { path: '/', label: 'Dashboard', icon: <DashboardIcon /> },
  { path: '/habits', label: 'Habits', icon: <HabitsIcon /> },
  { path: '/room', label: 'Focus Room', icon: <RoomIcon /> },
];

/* ─── Dashboard Page ─── */
function Dashboard() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 h-full overflow-y-auto pr-2 pb-6"
      style={{ scrollbarGutter: 'stable' }}>
      {/* Top row: Live Score (large) */}
      <div className="lg:col-span-1">
        <LiveScore />
      </div>
      <div className="lg:col-span-2">
        <DeepWorkRamp />
      </div>

      {/* Middle row: Heatmap (full width) */}
      <div className="lg:col-span-2">
        <Heatmap />
      </div>
      <div className="lg:col-span-1">
        <FocusDebt />
      </div>
    </div>
  );
}

/* ─── Main App ─── */
export default function App() {
  const location = useLocation();
  const [interventionMsg, setInterventionMsg] = useState(null);

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
      {/* ─── Sidebar ─── */}
      <aside className="w-[220px] flex-shrink-0 flex flex-col border-r"
        style={{
          background: 'var(--gradient-sidebar)',
          borderColor: 'var(--glass-border)',
        }}>
        {/* Logo / titlebar drag */}
        <div className="titlebar-drag px-5 pt-6 pb-8">
          <div className="titlebar-no-drag flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--gradient-purple)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <div>
              <span className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                MindForge
              </span>
              <span className="block text-[10px] font-medium tracking-widest uppercase"
                style={{ color: 'var(--text-tertiary)' }}>
                Focus Engine
              </span>
            </div>
          </div>
        </div>

        {/* Nav items */}
        <nav className="flex-1 px-3">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1 transition-all duration-200 group"
                style={{
                  background: isActive ? 'var(--accent-purple-glow)' : 'transparent',
                  color: isActive ? '#A78BFA' : 'var(--text-secondary)',
                }}
              >
                <span className="transition-transform duration-200 group-hover:scale-110">
                  {item.icon}
                </span>
                <span className="text-sm font-medium">{item.label}</span>
                {isActive && (
                  <div className="ml-auto w-1.5 h-1.5 rounded-full" style={{ background: 'var(--accent-purple)' }} />
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom: version info */}
        <div className="px-5 py-4 border-t" style={{ borderColor: 'var(--glass-border)' }}>
          <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            MindForge v1.0.0
          </p>
        </div>
      </aside>

      {/* ─── Main Content ─── */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Titlebar drag region */}
        <div className="titlebar-drag h-8 flex-shrink-0" />

        {/* Intervention banner */}
        {interventionMsg && (
          <div className="mx-5 mb-3 px-4 py-3 rounded-xl flex items-center justify-between animate-slide-up"
            style={{
              background: 'rgba(216, 90, 48, 0.15)',
              border: '1px solid rgba(216, 90, 48, 0.3)',
            }}>
            <span className="text-sm" style={{ color: '#F97316' }}>{interventionMsg}</span>
            <button
              onClick={() => setInterventionMsg(null)}
              className="text-xs px-3 py-1 rounded-lg transition-colors duration-200"
              style={{ background: 'rgba(216, 90, 48, 0.2)', color: '#F97316' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Page content */}
        <div className="flex-1 overflow-hidden px-5">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/habits" element={<DailyHabits />} />
            <Route path="/room" element={<FocusRoom />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}
