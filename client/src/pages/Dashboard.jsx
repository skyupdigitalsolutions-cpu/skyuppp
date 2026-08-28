import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { inr, dt, route, STATUS_TONE } from '../lib/format.js';
import { Stat, Pill, Spinner, ErrorNote, Empty } from '../components/Bits.jsx';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [s, b] = await Promise.all([api.stats(), api.bookings({ limit: 8 })]);
      setStats(s);
      setRecent(b.items);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  if (loading && !stats) return <Spinner label="Loading overview" />;
  if (error) return <ErrorNote message={error} onRetry={load} />;

  const s = stats || {};
  const live = (s.byStatus?.CONFIRMED || 0) + (s.byStatus?.ALLOCATED || 0) + (s.byStatus?.EN_ROUTE || 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Stat label="Bookings today" value={s.bookingsToday ?? 0} />
        <Stat label="Live bookings" value={live} sub="Confirmed to en route" />
        <Stat label="Upcoming trips" value={s.upcomingTrips ?? 0} />
        <Stat label="Revenue 30d" value={inr(s.revenue30d)} sub={`${s.paidBookings30d ?? 0} paid`} />
        <Stat label="Chats last hour" value={s.activeChats ?? 0} />
      </div>

      <div className="card">
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <h2 className="font-semibold">Latest bookings</h2>
          <Link to="/bookings" className="text-sm text-brand font-medium">See all</Link>
        </div>

        {recent.length === 0 ? (
          <Empty title="No bookings yet" hint="They appear here the moment someone books on WhatsApp." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-canvas">
                <tr>
                  <th className="th">Booking</th>
                  <th className="th">Route</th>
                  <th className="th">Pickup</th>
                  <th className="th">Fare</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((b) => (
                  <tr key={b.bookingId} className="hover:bg-canvas/60">
                    <td className="td">
                      <Link to={`/bookings/${b.bookingId}`} className="font-mono text-brand font-medium">
                        {b.bookingId}
                      </Link>
                      <div className="text-xs text-slateish mt-0.5">{b.customer?.name}</div>
                    </td>
                    <td className="td max-w-xs truncate">{route(b)}</td>
                    <td className="td whitespace-nowrap">{dt(b.pickupAt)}</td>
                    <td className="td tabular-nums">{inr(b.fare?.total)}</td>
                    <td className="td"><Pill tone={STATUS_TONE[b.status]}>{b.status.replace('_', ' ')}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
