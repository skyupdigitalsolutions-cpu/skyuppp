import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { inr, dt, dateOnly, route, STATUS_TONE, PAY_TONE } from '../lib/format.js';
import { Pill, Spinner, ErrorNote } from '../components/Bits.jsx';

const NEXT = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ALLOCATED', 'CANCELLED'],
  ALLOCATED: ['EN_ROUTE', 'CANCELLED'],
  EN_ROUTE: ['ONGOING'],
  ONGOING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: []
};

function Row({ label, children }) {
  return (
    <div className="flex gap-4 py-2 border-b border-line last:border-0">
      <span className="text-sm text-slateish w-36 shrink-0">{label}</span>
      <span className="text-sm">{children ?? '—'}</span>
    </div>
  );
}

export default function BookingDetail() {
  const { bookingId } = useParams();
  const [b, setB] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [driver, setDriver] = useState({ name: '', phone: '', vehicleNumber: '' });
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');

  const load = async () => {
    setError('');
    try { setB(await api.booking(bookingId)); }
    catch (err) { setError(err.message); }
  };

  useEffect(() => { load(); }, [bookingId]);

  const act = async (label, fn) => {
    setBusy(label);
    setError('');
    try {
      await fn();
      await load();
      setToast(`${label} done`);
      setTimeout(() => setToast(''), 2500);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  if (error && !b) return <ErrorNote message={error} onRetry={load} />;
  if (!b) return <Spinner label="Loading booking" />;

  const corporate = b.invoiceType === 'CORPORATE';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/bookings" className="text-sm text-slateish">← Bookings</Link>
        <h1 className="font-mono text-lg font-bold">{b.bookingId}</h1>
        <Pill tone={STATUS_TONE[b.status]}>{b.status.replace('_', ' ')}</Pill>
        <Pill tone={PAY_TONE[b.paymentStatus]}>{b.paymentStatus.replace('_', ' ')}</Pill>
        {toast && <span className="text-sm text-signal-ok ml-auto">{toast}</span>}
      </div>

      <ErrorNote message={error} />

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <section className="card p-5">
            <h2 className="font-semibold mb-3">Trip</h2>
            <Row label="Type">{b.tripType.replace('_', ' ')}</Row>
            <Row label="Route">{route(b)}</Row>
            {b.viaStops?.length > 0 && <Row label="Via stops">{b.viaStops.join(', ')}</Row>}
            <Row label="Pickup">{dt(b.pickupAt)}</Row>
            {b.returnAt && <Row label="Return">{dt(b.returnAt)}</Row>}
            {b.localPackage && <Row label="Package">{b.localPackage.replace('_', ' hrs / ')} km</Row>}
            {b.flightNumber && <Row label="Flight">{b.flightNumber}</Row>}
            <Row label="Vehicle">{b.vehicle?.name} · {b.vehicle?.seats} seats</Row>
            <Row label="Passengers">{b.passengers}</Row>
            {b.customer?.specialInstructions && <Row label="Note">{b.customer.specialInstructions}</Row>}
          </section>

          <section className="card p-5">
            <h2 className="font-semibold mb-3">Customer</h2>
            <Row label="Name">{b.customer?.name}</Row>
            <Row label="Phone">+{b.customer?.phone}</Row>
            <Row label="WhatsApp">+{b.waId}</Row>
            {b.customer?.email && <Row label="Email">{b.customer.email}</Row>}
            {corporate && <Row label="Company">{b.customer?.companyName}</Row>}
            {corporate && b.customer?.gstin && <Row label="GSTIN">{b.customer.gstin}</Row>}
          </section>

          <section className="card p-5">
            <h2 className="font-semibold mb-3">Timeline</h2>
            <ol className="space-y-2.5">
              {(b.statusHistory || []).map((h, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="text-slateish w-32 shrink-0 tabular-nums">{dt(h.at)}</span>
                  <span className="font-medium">{h.status.replace('_', ' ')}</span>
                  <span className="text-slateish">{h.note || h.by}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="font-semibold mb-3">Fare</h2>
            <Row label="Base fare">{inr(b.fare?.baseFare)}</Row>
            {b.fare?.surgeFee > 0 && <Row label="Surge (5%)">{inr(b.fare.surgeFee)}</Row>}
            {corporate && <Row label="CGST 2.5%">{inr(b.fare?.cgst)}</Row>}
            {corporate && <Row label="SGST 2.5%">{inr(b.fare?.sgst)}</Row>}
            <div className="flex justify-between pt-3 mt-1 border-t border-line">
              <span className="font-semibold text-sm">Total</span>
              <span className="font-bold tabular-nums">{inr(b.fare?.total)}</span>
            </div>
            <p className="text-xs text-slateish mt-3">
              {b.paymentMode === 'CASH' ? 'Driver collects at the end of the trip.' : 'Paid online via Razorpay.'}
              {b.fare?.distanceKm ? ` Approx ${b.fare.distanceKm} km.` : ''}
            </p>
            {b.razorpay?.paymentId && (
              <p className="text-xs font-mono text-slateish mt-1 break-all">{b.razorpay.paymentId}</p>
            )}
            {b.invoiceNo && (
              <a className="btn-ghost w-full mt-3" target="_blank" rel="noreferrer"
                 href={`/invoices/${b.bookingId}.pdf`}>
                Open invoice {b.invoiceNo}
              </a>
            )}
          </section>

          {NEXT[b.status]?.length > 0 && (
            <section className="card p-5">
              <h2 className="font-semibold mb-3">Move status</h2>
              <div className="flex flex-wrap gap-2">
                {NEXT[b.status].map((s) => (
                  <button
                    key={s}
                    className={s === 'CANCELLED' ? 'btn-danger' : 'btn-ghost'}
                    disabled={busy === s}
                    onClick={() =>
                      s === 'CANCELLED'
                        ? act(s, () => api.cancelBooking(b.bookingId, { reason: 'Cancelled from console' }))
                        : act(s, () => api.setStatus(b.bookingId, s))
                    }
                  >
                    {busy === s ? 'Working…' : s.replace('_', ' ')}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slateish mt-3">
                The customer gets a WhatsApp message on every change.
              </p>
            </section>
          )}

          <section className="card p-5">
            <h2 className="font-semibold mb-3">Driver</h2>
            {b.driver?.name ? (
              <>
                <Row label="Name">{b.driver.name}</Row>
                <Row label="Phone">+{b.driver.phone}</Row>
                <Row label="Vehicle">{b.driver.vehicleNumber}</Row>
                <Row label="Assigned">{dt(b.driver.allocatedAt)}</Row>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="label">Driver name</label>
                  <input className="input" value={driver.name}
                    onChange={(e) => setDriver({ ...driver, name: e.target.value })} />
                </div>
                <div>
                  <label className="label">Phone (with 91)</label>
                  <input className="input" value={driver.phone}
                    onChange={(e) => setDriver({ ...driver, phone: e.target.value })} />
                </div>
                <div>
                  <label className="label">Vehicle number</label>
                  <input className="input" value={driver.vehicleNumber}
                    onChange={(e) => setDriver({ ...driver, vehicleNumber: e.target.value })} />
                </div>
                <button
                  className="btn-primary w-full"
                  disabled={!driver.name || !driver.phone || busy === 'driver'}
                  onClick={() => act('driver', () => api.setDriver(b.bookingId, driver))}
                >
                  {busy === 'driver' ? 'Assigning…' : 'Assign driver'}
                </button>
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="font-semibold mb-3">Message the customer</h2>
            <textarea
              className="input h-24 py-2 resize-none"
              placeholder="Sent straight to their WhatsApp"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <button
              className="btn-primary w-full mt-3"
              disabled={!message.trim() || busy === 'message'}
              onClick={() => act('message', async () => {
                await api.messageBooking(b.bookingId, message);
                setMessage('');
              })}
            >
              {busy === 'message' ? 'Sending…' : 'Send message'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
