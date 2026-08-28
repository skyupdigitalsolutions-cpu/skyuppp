import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { inr } from '../lib/format.js';
import { Spinner, ErrorNote, Pill } from '../components/Bits.jsx';

const CAT_LABEL = { CABS: 'Cabs', TEMPO_BUS: 'Tempo & Bus', LUXURY: 'Luxury' };

export default function Vehicles() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    try { setItems((await api.vehicles()).items); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    try {
      await api.updateVehicle(editing._id, {
        perKmRate: Number(editing.perKmRate),
        driverBhata: Number(editing.driverBhata),
        airportFlatFare: Number(editing.airportFlatFare || 0),
        active: editing.active
      });
      setEditing(null);
      await load();
    } catch (err) { setError(err.message); }
  };

  if (loading) return <Spinner label="Loading vehicles" />;

  const grouped = items.reduce((acc, v) => {
    (acc[v.category] ||= []).push(v);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <ErrorNote message={error} onRetry={load} />

      {Object.entries(grouped).map(([cat, list]) => (
        <section key={cat} className="card">
          <h2 className="font-semibold px-4 py-3 border-b border-line">{CAT_LABEL[cat] || cat}</h2>
          <table className="w-full">
            <thead className="bg-canvas">
              <tr>
                <th className="th">Vehicle</th>
                <th className="th">Seats</th>
                <th className="th">Per km</th>
                <th className="th">Driver bhata</th>
                <th className="th">Airport flat</th>
                <th className="th">Status</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody>
              {list.map((v) => (
                <tr key={v._id} className="hover:bg-canvas/60">
                  <td className="td">
                    {v.name}
                    <div className="text-xs text-slateish">{v.tagline}</div>
                  </td>
                  <td className="td tabular-nums">{v.seats}</td>
                  <td className="td tabular-nums">{inr(v.perKmRate)}</td>
                  <td className="td tabular-nums">{inr(v.driverBhata)}</td>
                  <td className="td tabular-nums">{v.airportFlatFare ? inr(v.airportFlatFare) : '—'}</td>
                  <td className="td">
                    <Pill tone={v.active ? 'bg-emerald-50 text-emerald-800' : 'bg-gray-100 text-gray-700'}>
                      {v.active ? 'Bookable' : 'Hidden'}
                    </Pill>
                  </td>
                  <td className="td text-right">
                    <button className="btn-ghost" onClick={() => setEditing({ ...v })}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {editing && (
        <div className="fixed inset-0 bg-black/40 grid place-items-center p-5 z-30" onClick={() => setEditing(null)}>
          <div className="card p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold">{editing.name}</h3>
            <p className="text-sm text-slateish mb-4">Rate changes apply to new quotes right away.</p>

            <div className="space-y-3">
              <div>
                <label className="label">Per km rate</label>
                <input type="number" className="input" value={editing.perKmRate}
                  onChange={(e) => setEditing({ ...editing, perKmRate: e.target.value })} />
              </div>
              <div>
                <label className="label">Driver bhata (per day)</label>
                <input type="number" className="input" value={editing.driverBhata}
                  onChange={(e) => setEditing({ ...editing, driverBhata: e.target.value })} />
              </div>
              <div>
                <label className="label">Airport flat fare (0 for per-km)</label>
                <input type="number" className="input" value={editing.airportFlatFare || 0}
                  onChange={(e) => setEditing({ ...editing, airportFlatFare: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.active}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                Bookable on WhatsApp
              </label>
            </div>

            <div className="flex gap-2 mt-5">
              <button className="btn-primary flex-1" onClick={save}>Save changes</button>
              <button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
