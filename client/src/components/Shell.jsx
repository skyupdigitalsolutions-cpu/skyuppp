import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { setToken } from '../lib/api.js';

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/bookings', label: 'Bookings' },
  { to: '/chats', label: 'Chats' },
  { to: '/vehicles', label: 'Vehicles' }
];

export default function Shell() {
  const nav = useNavigate();

  const signOut = () => {
    setToken('');
    nav('/login', { replace: true });
  };

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-line sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-5 h-14 flex items-center gap-6">
          <div className="flex items-baseline gap-2">
            <span className="font-bold tracking-tight text-brand">ABHI CABS</span>
            <span className="text-xs text-slateish">Bot console</span>
          </div>

          <nav className="flex items-center gap-1 ml-2">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `px-3 h-8 inline-flex items-center rounded-lg text-sm font-medium transition-colors ${
                    isActive ? 'bg-brand-light text-brand' : 'text-slateish hover:bg-canvas'
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>

          <button onClick={signOut} className="btn-ghost ml-auto">Sign out</button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6">
        <Outlet />
      </main>
    </div>
  );
}
