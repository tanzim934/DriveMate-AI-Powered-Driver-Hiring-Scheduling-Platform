import { useEffect, useState } from 'react';
import { api, mediaUrl } from '../lib/api.js';
import { fmtDate, taka, VEHICLE_LABEL } from '../lib/format.js';
import Modal from './Modal.jsx';
import { Avatar, Spinner, Stars, StatusBadge } from './ui.jsx';

function FieldValue({ label, value }) {
  return <div className="min-w-0 rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-words text-sm font-semibold text-slate-800">{value || '—'}</p></div>;
}

function dateTime(value) {
  return value ? new Date(value).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

export default function AdminDriverProfileModal({ driverId, onClose }) {
  const [driver, setDriver] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!driverId) return undefined;
    let active = true;
    setDriver(null);
    setError('');
    setLoading(true);
    api.adminDriverProfile(driverId)
      .then((data) => active && setDriver(data))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [driverId]);

  const downloadLicense = async () => {
    if (!driver) return;
    setDownloading(true);
    try {
      const blob = await api.licenseDocument(driver.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `license-${driver.username}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal open={!!driverId} onClose={onClose} title="Driver profile" className="max-h-[92vh] max-w-3xl overflow-hidden">
      {loading ? <div className="grid min-h-48 place-items-center"><Spinner className="!h-8 !w-8 !border-brand-200 !border-t-brand-700" /></div>
        : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
          : driver && (
            <div className="max-h-[72vh] space-y-5 overflow-y-auto pr-1">
              <section className="flex flex-wrap items-center gap-4 rounded-2xl bg-brand-50 p-4">
                <Avatar src={mediaUrl(driver.photo)} name={driver.username} className="h-20 w-20 rounded-2xl text-xl" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Driver #{driver.id}</p>
                  <h2 className="mt-1 truncate text-xl font-extrabold text-slate-900">
                    {[driver.first_name, driver.last_name].filter(Boolean).join(' ') || driver.username}
                  </h2>
                  <p className="text-sm text-slate-600">@{driver.username}</p>
                </div>
                <StatusBadge status={driver.status} />
              </section>

              <section>
                <h3 className="mb-3 font-bold text-slate-800">Account information</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <FieldValue label="ইমেইল" value={driver.email} />
                  <FieldValue label="ফোন" value={driver.phone} />
                  <FieldValue label="অ্যাকাউন্ট তৈরি" value={dateTime(driver.account_created_at)} />
                  <FieldValue label="ড্রাইভার প্রোফাইল তৈরি" value={dateTime(driver.created_at)} />
                </div>
              </section>

              <section>
                <h3 className="mb-3 font-bold text-slate-800">Driving profile</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <FieldValue label="লাইসেন্স নম্বর" value={driver.license} />
                  <FieldValue label="অভিজ্ঞতা" value={`${driver.experience} বছর`} />
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Rating</p>
                    <div className="mt-1 flex items-center gap-2"><Stars value={driver.rating} /><b className="text-sm">{Number(driver.rating).toFixed(1)} ({driver.rating_count} review)</b></div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                    <div><p className="text-xs text-slate-500">Licence document</p><p className="mt-1 text-sm font-semibold">{driver.license_document ? 'জমা দেওয়া হয়েছে' : 'জমা নেই'}</p></div>
                    {driver.license_document && <button type="button" onClick={downloadLicense} disabled={downloading} className="btn-ghost !px-3 !py-1.5 text-xs">{downloading ? 'লোড…' : 'ডাউনলোড'}</button>}
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-3 font-bold text-slate-800">Service & rates</h3>
                <div className="grid gap-2 sm:grid-cols-3">
                  <FieldValue label="গাড়ির ধরন" value={driver.vehicles.map((vehicle) => VEHICLE_LABEL[vehicle] || vehicle).join(', ')} />
                  <FieldValue label="Service area" value={driver.areas.join(', ')} />
                  <div className="rounded-xl bg-slate-50 p-3 text-sm"><p className="mb-1 text-xs text-slate-500">ভাড়ার rate</p><p>ঘণ্টা: <b>{taka(driver.rates.hourly)}</b></p><p>একমুখী: <b>{taka(driver.rates.one_way)}</b></p><p>রাউন্ড ট্রিপ: <b>{taka(driver.rates.round_trip)}</b></p></div>
                </div>
              </section>

              <section>
                <h3 className="mb-3 font-bold text-slate-800">Booking summary</h3>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <FieldValue label="মোট booking" value={driver.booking_summary.total} />
                  <FieldValue label="সম্পন্ন" value={driver.booking_summary.completed} />
                  <FieldValue label="চলমান / অপেক্ষমাণ" value={driver.booking_summary.active} />
                </div>
              </section>

              <section>
                <h3 className="mb-3 font-bold text-slate-800">Availability slots</h3>
                {driver.availability_slots.length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">কোনো আলাদা slot যোগ করা নেই; default-ভাবে available ধরা হয়।</p>
                  : <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100 px-3">
                    {driver.availability_slots.map((slot) => <div key={slot.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{fmtDate(slot.date)} · {slot.start_time}–{slot.end_time}</span><span className={`badge ${slot.is_available ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{slot.is_available ? 'Available' : 'Unavailable'}</span></div>)}
                  </div>}
              </section>
            </div>
          )}
    </Modal>
  );
}
