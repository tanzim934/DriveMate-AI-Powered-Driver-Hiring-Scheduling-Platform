import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { fmtDate, fmtTime } from '../lib/format.js';
import { Spinner } from './ui.jsx';

export default function DriverAvailabilityPreview({ driver, date }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    api.driverAvailabilityCalendar(driver.id, date)
      .then((data) => active && setResult(data))
      .catch((err) => active && setError(err.message))
    return () => { active = false; };
  }, [driver.id, date]);

  if (error) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!result) return <div className="grid min-h-28 place-items-center"><Spinner className="!border-brand-200 !border-t-brand-700" /></div>;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-brand-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{result.driver_name} · {fmtDate(result.date)}</p>
        <p className="mt-1 text-sm text-slate-600">বুকিং conflict ও driver's availability ধরে খালি সময় দেখানো হচ্ছে।</p>
      </div>
      {result.windows.length === 0 ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">এই দিনে আর কোনো খালি সময় নেই। অন্য driver বা তারিখ বেছে নিন।</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {result.windows.map((window, index) => (
            <div key={`${window.start_time}-${index}`} className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-100 text-emerald-700">✓</span>
              <span><span className="block text-xs text-emerald-700">খালি সময়</span><b className="text-sm text-slate-800">{fmtTime(window.start_time)} – {fmtTime(window.end_time)}</b></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
