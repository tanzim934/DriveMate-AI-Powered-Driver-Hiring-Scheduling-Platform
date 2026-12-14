import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { VEHICLE_LABEL, taka } from '../../lib/format.js';
import { Empty, Spinner, Stars, StatusBadge } from '../../components/ui.jsx';
import AdminDriverProfileModal from '../../components/AdminDriverProfileModal.jsx';

const FILTERS = [
  ['pending', 'অপেক্ষমাণ'],
  ['approved', 'অনুমোদিত'],
  ['rejected', 'প্রত্যাখ্যাত'],
  ['', 'সব'],
];

const SAMPLE_CSV = 'driver_id,date,start_time,end_time,is_available\n1,2026-12-01,09:00,13:00,false\n1,2026-12-02,10:00,18:00,true\n';

export default function AdminDashboard() {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [drivers, setDrivers] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [audit, setAudit] = useState(null);
  const [profileDriverId, setProfileDriverId] = useState(null);

  const loadStats = useCallback(async () => {
    try {
      setStats(await api.adminStats());
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  const loadDrivers = useCallback(async () => {
    try {
      setDrivers(await api.adminDrivers(filter));
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [filter, toast]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    setDrivers(null);
    loadDrivers();
  }, [loadDrivers]);

  useEffect(() => { api.auditEvents().then(setAudit).catch(() => setAudit([])); }, []);

  const downloadDocument = async (driver) => {
    try {
      const blob = await api.licenseDocument(driver.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `license-${driver.username}`; a.click();
      URL.revokeObjectURL(url);
    } catch (err) { toast(err.message, 'error'); }
  };

  const decide = async (id, status) => {
    setBusyId(id);
    try {
      await api.driverDecision(id, status);
      toast(status === 'approved' ? 'ড্রাইভার অনুমোদিত ✅' : 'আবেদন প্রত্যাখ্যাত', 'success');
      await Promise.all([loadDrivers(), loadStats()]);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const cards = stats
    ? [
        ['অনুমোদিত ড্রাইভার', stats.approved_drivers, '🟢'],
        ['অপেক্ষমাণ আবেদন', stats.pending_drivers, '🟡'],
        ['মোট বুকিং', stats.total_bookings, '🧾'],
        ['সম্পন্ন ট্রিপ', stats.completed_trips, '✅'],
        ['মোট completed trip fare', taka(stats.gross_fares), '🚘'],
        [`Platform commission (${stats.commission_percent}%)`, taka(stats.platform_revenue), '💰'],
        ['Driver-দের প্রাপ্য (হিসাব)', taka(stats.driver_earnings), '🧑‍✈️'],
      ]
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-brand-800">অ্যাডমিন ড্যাশবোর্ড</h1>
        <button onClick={loadStats} className="btn-ghost !py-1.5 text-sm">
          🔄 রিফ্রেশ
        </button>
      </div>

      {/* ----- Stats ----- */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats
          ? cards.map(([label, value, icon]) => (
              <div key={label} className="card p-5">
                <div className="text-2xl">{icon}</div>
                <p className="mt-2 text-sm text-slate-500">{label}</p>
                <p className="text-2xl font-extrabold text-slate-800">{value}</p>
              </div>
            ))
          : Array.from({ length: 7 }, (_, i) => <div key={i} className="card h-28 animate-pulse bg-slate-100" />)}
      </div>
      <p className="-mt-5 text-xs text-slate-500">Commission completed booking-এর fare থেকে হিসাব করা; এটি এখনো payment gateway বা স্বয়ংক্রিয় collection নয়।</p>

      {/* ----- Driver registrations ----- */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-800">ড্রাইভার রেজিস্ট্রেশন</h2>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([key, label]) => (
              <button
                key={key || 'all'}
                onClick={() => setFilter(key)}
                className={`chip ${filter === key ? '!border-brand-600 !bg-brand-700 !text-white' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {drivers === null ? (
          <div className="grid place-items-center py-12">
            <Spinner className="!h-8 !w-8 !border-brand-200 !border-t-brand-700" />
          </div>
        ) : drivers.length === 0 ? (
          <Empty icon="✅" title="এই তালিকায় কিছু নেই" />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">ড্রাইভার</th>
                  <th className="px-4 py-3">লাইসেন্স</th>
                  <th className="px-4 py-3">ডকুমেন্ট</th>
                  <th className="px-4 py-3">গাড়ি</th>
                  <th className="px-4 py-3">রেটিং</th>
                  <th className="px-4 py-3">অবস্থা</th>
                  <th className="px-4 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drivers.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-semibold">
                      <button type="button" onClick={() => setProfileDriverId(d.id)} className="text-left text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-900">
                        {d.username}<span className="ml-1 text-[10px] font-normal text-slate-400">profile</span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{d.license || '—'}</td>
                    <td className="px-4 py-3">{d.license_document ? <button onClick={() => downloadDocument(d)} className="text-brand-700 underline">ডাউনলোড</button> : <span className="text-slate-400">জমা নেই</span>}</td>
                    <td className="px-4 py-3 text-slate-600">{d.vehicles.map((v) => VEHICLE_LABEL[v] || v).join(', ') || '—'}</td>
                    <td className="px-4 py-3">
                      <Stars value={d.rating} /> <span className="text-slate-400">({d.rating_count})</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {d.status !== 'approved' && (
                          <button
                            disabled={busyId === d.id}
                            onClick={() => decide(d.id, 'approved')}
                            className="btn-success !px-3 !py-1.5 text-xs"
                          >
                            অনুমোদন
                          </button>
                        )}
                        {d.status !== 'rejected' && (
                          <button
                            disabled={busyId === d.id}
                            onClick={() => decide(d.id, 'rejected')}
                            className="btn-danger !px-3 !py-1.5 text-xs"
                          >
                            বাতিল
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AvailabilityImport />
      <AdminDriverProfileModal driverId={profileDriverId} onClose={() => setProfileDriverId(null)} />
      <section className="card space-y-4 p-6">
        <div><h2 className="text-lg font-bold text-slate-800">Audit history</h2><p className="text-sm text-slate-500">সর্বশেষ ২০০টি approval, booking ও payment পরিবর্তন।</p></div>
        {audit === null ? <Spinner /> : audit.length === 0 ? <p className="text-sm text-slate-500">এখনও কোনো event নেই।</p> : <div className="max-h-96 overflow-auto divide-y divide-slate-100">{audit.map(e=><div key={e.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span><b>{e.action}</b> · {e.actor}{e.booking_id ? ` · booking #${e.booking_id}` : ''}{e.driver !== '—' ? ` · ${e.driver}` : ''}</span><span className="text-slate-500">{new Date(e.created_at).toLocaleString()}</span></div>)}</div>}
      </section>
    </div>
  );
}

/* ======================= Availability CSV import ======================= */
function AvailabilityImport() {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const upload = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setResult(null);
    try {
      const r = await api.importAvailability(file);
      setResult(r);
      toast(`${r.created} টি slot যোগ হয়েছে`, 'success');
    } catch (err) {
      setResult({ failed: true, message: err.message, errors: Array.isArray(err.errors) ? err.errors : [] });
      toast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'availability-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card max-w-2xl space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold text-slate-800">ড্রাইভার availability ইমপোর্ট (CSV)</h2>
        <p className="mt-1 text-sm text-slate-500">
          কলাম: <code className="rounded bg-slate-100 px-1">driver_id, date, start_time, end_time, is_available</code>
        </p>
      </div>

      <form onSubmit={upload} className="space-y-3">
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={!file || uploading} className="btn-primary">
            {uploading && <Spinner />} আপলোড করুন
          </button>
          <button type="button" onClick={downloadSample} className="btn-ghost">
            ⬇️ স্যাম্পল CSV
          </button>
        </div>
      </form>

      {result && (
        <div className={`rounded-xl p-4 text-sm ${result.failed ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {result.failed ? result.message : `✅ ${result.created} টি slot যোগ হয়েছে`}
          {result.errors?.length > 0 && (
            <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
              {result.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
