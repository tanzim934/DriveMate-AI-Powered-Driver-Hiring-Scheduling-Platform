import { useState } from 'react';
import { STATUS_LABEL } from '../lib/format.js';

// ছবি থাকলে ছবি, না থাকলে বা লোড ব্যর্থ হলে নামের প্রথম দুই অক্ষর
export function Avatar({ src, name = '', className = 'h-14 w-14 rounded-2xl text-lg' }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return <img src={src} alt={name} onError={() => setFailed(true)} className={`${className} shrink-0 object-cover`} />;
  }
  return (
    <div className={`${className} grid shrink-0 place-items-center bg-gradient-to-br from-brand-500 to-brand-800 font-bold text-white`}>
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

export function Spinner({ className = '' }) {
  return (
    <span
      className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white ${className}`}
      aria-hidden="true"
    />
  );
}

const STATUS_STYLE = {
  requested: 'bg-amber-100 text-amber-700',
  pending: 'bg-amber-100 text-amber-700',
  accepted: 'bg-emerald-100 text-emerald-700',
  approved: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-red-100 text-red-600',
  cancelled: 'bg-slate-200 text-slate-600',
  completed: 'bg-brand-100 text-brand-700',
};

export function StatusBadge({ status }) {
  return (
    <span className={`badge ${STATUS_STYLE[status] || 'bg-slate-100 text-slate-600'}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}

export function Stars({ value }) {
  const v = Math.round(Number(value) || 0);
  return (
    <span className="text-sm tracking-tight" aria-label={`রেটিং ${v} এর মধ্যে ৫`}>
      <span className="text-amber-400">{'★'.repeat(v)}</span>
      <span className="text-slate-300">{'★'.repeat(5 - v)}</span>
    </span>
  );
}

export function Empty({ icon = '📭', title, children }) {
  return (
    <div className="card grid place-items-center p-10 text-center">
      <div className="text-4xl">{icon}</div>
      <p className="mt-3 font-semibold text-slate-700">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}
