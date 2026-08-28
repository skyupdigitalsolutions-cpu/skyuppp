export const inr = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export const dt = (d) =>
  d ? new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
  }) : '—';

export const dateOnly = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export const STATUS_TONE = {
  PENDING: 'bg-amber-50 text-amber-800',
  CONFIRMED: 'bg-blue-50 text-blue-800',
  ALLOCATED: 'bg-indigo-50 text-indigo-800',
  EN_ROUTE: 'bg-violet-50 text-violet-800',
  ONGOING: 'bg-cyan-50 text-cyan-800',
  COMPLETED: 'bg-emerald-50 text-emerald-800',
  CANCELLED: 'bg-red-50 text-red-800',
  EXPIRED: 'bg-gray-100 text-gray-700'
};

export const PAY_TONE = {
  PAID: 'bg-emerald-50 text-emerald-800',
  PENDING: 'bg-amber-50 text-amber-800',
  UNPAID: 'bg-gray-100 text-gray-700',
  FAILED: 'bg-red-50 text-red-800',
  REFUND_PENDING: 'bg-orange-50 text-orange-800',
  REFUNDED: 'bg-gray-100 text-gray-700'
};

export const route = (b) =>
  [b.pickup, ...(b.viaStops || []), b.drop].filter(Boolean).join(' → ');
