import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { inr, dt, route, STATUS_TONE, PAY_TONE } from '../lib/format.js';
import { Pill, Spinner, ErrorNote, Empty } from '../components/Bits.jsx';

const STATUSES = ['PENDING', 'CONFIRMED', 'ALLOCATED', 'EN_ROUTE', 'ONGOING', 'COMPLETED', 'CANCELLED', 'EXPIRED'];

export default function Bookings() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.bookings({ q, status, page, limit: 25 }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [status, page]);

  const search = (e) => { e.preventDefault(); setPage(1); load(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <form onSubmit={search} className="flex gap-2">
          <input
            className="input w-64"
            placeholder="Booking ID, name, phone or city"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="btn-primary">Search</button>
        </form>

        <select className="input w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </select>

        <span className="text-sm text-slateish ml-auto">{data.total} bookings</span>
      </div>

      <ErrorNote message={error} onRetry={load} />

      {loading ? (
        <Spinner label="Loading bookings" />
      ) : data.items.length === 0 ? (
        <Empty title="Nothing matches that" hint="Clear the search or pick a different status." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="bg-canvas">
              <tr>
                <th className="th">Booking</th>
                <th className="th">Customer</th>
                <th className="th">Route</th>
                <th className="th">Pickup</th>
                <th className="th">Vehicle</th>
                <th className="th">Fare</th>
                <th className="th">Payment</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.bookingId} className="hover:bg-canvas/60">
                  <td className="td">
                    <Link to={`/bookings/${b.bookingId}`} className="font-mono text-brand font-medium">
                      {b.bookingId}
                    </Link>
                    <div className="text-xs text-slateish mt-0.5">{b.tripType.replace('_', ' ')}</div>
                  </td>
                  <td className="td">
                    {b.customer?.name}
                    <div className="text-xs text-slateish font-mono">+{b.customer?.phone}</div>
                  </td>
                  <td className="td max-w-[16rem] truncate">{route(b)}</td>
                  <td className="td whitespace-nowrap">{dt(b.pickupAt)}</td>
                  <td className="td">{b.vehicle?.name}</td>
                  <td className="td tabular-nums">{inr(b.fare?.total)}</td>
                  <td className="td"><Pill tone={PAY_TONE[b.paymentStatus]}>{b.paymentStatus.replace('_', ' ')}</Pill></td>
                  <td className="td"><Pill tone={STATUS_TONE[b.status]}>{b.status.replace('_', ' ')}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-sm text-slateish">Page {page} of {data.pages}</span>
          <button className="btn-ghost" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
