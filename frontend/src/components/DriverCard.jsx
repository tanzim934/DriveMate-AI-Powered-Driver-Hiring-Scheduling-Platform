import { Avatar, Stars } from './ui.jsx';
import { VEHICLE_LABEL, taka } from '../lib/format.js';
import { mediaUrl } from '../lib/api.js';

export default function DriverCard({ driver, recommended = false, saved, onSave, onBook, onAvailability }) {
  const rating = Number(driver.rating || 0).toFixed(1);

  return (
    <div className="card relative flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-md">
      {recommended && (
        <span className="absolute -top-3 left-5 rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-700">
          🤖 AI Recommended Best Match
        </span>
      )}

      <div className="flex items-start gap-4">
        <Avatar src={mediaUrl(driver.photo)} name={driver.username} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-bold text-slate-800">{driver.username}</h3>
            <button
              type="button"
              onClick={onSave}
              aria-label={saved ? 'সেভ সরান' : 'ড্রাইভার সেভ করুন'}
              className={`text-xl leading-none ${saved ? 'text-red-500' : 'text-slate-300 hover:text-red-400'}`}
            >
              {saved ? '♥' : '♡'}
            </button>
          </div>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-600">
            <Stars value={driver.rating} />
            <span>
              {rating} <span className="text-slate-400">({driver.rating_count} রিভিউ)</span>
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">{driver.experience} বছরের অভিজ্ঞতা</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {driver.vehicles.map((v) => (
          <span key={v} className="badge bg-slate-100 text-slate-600">
            {VEHICLE_LABEL[v] || v}
          </span>
        ))}
      </div>

      <p className="mt-3 text-sm text-slate-500">
        এলাকা: {driver.areas.slice(0, 3).join(', ')}
        {driver.areas.length > 3 && ` +${driver.areas.length - 3}`}
      </p>

      {driver.reason && (
        <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800">✨ {driver.reason}</p>
      )}

      <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-5">
        <div>
          <p className="text-xs text-slate-500">আনুমানিক ভাড়া</p>
          <p className="text-xl font-bold text-brand-800">{taka(driver.quote?.total ?? 0)}</p>
        </div>
        <div className="flex gap-2">
          {onAvailability && <button type="button" onClick={onAvailability} className="btn-ghost !py-2 text-sm">সময় দেখুন</button>}
          <button type="button" onClick={onBook} className="btn-primary !py-2">বুক করুন</button>
        </div>
      </div>
    </div>
  );
}
