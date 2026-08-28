export function Pill({ tone = 'bg-gray-100 text-gray-700', children }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function Empty({ title, hint, action }) {
  return (
    <div className="card p-10 text-center">
      <p className="font-semibold">{title}</p>
      {hint && <p className="text-sm text-slateish mt-1">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="card border-signal-bad/30 bg-red-50 p-4 text-sm">
      <p className="text-signal-bad font-medium">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-ghost mt-3">Try again</button>
      )}
    </div>
  );
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slateish p-6">
      <span className="h-3.5 w-3.5 rounded-full border-2 border-line border-t-brand animate-spin" />
      {label}
    </div>
  );
}

export function Stat({ label, value, sub }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-slateish uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold mt-1.5 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-slateish mt-0.5">{sub}</p>}
    </div>
  );
}
