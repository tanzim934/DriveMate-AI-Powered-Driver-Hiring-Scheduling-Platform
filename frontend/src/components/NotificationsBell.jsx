import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { homePath } from '../lib/format.js';

function dateLabel(value) {
  return new Date(value).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function NotificationsBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await api.notifications();
      setItems(data.notifications);
      setUnread(data.unread_count);
    } catch {
      // Brief network interruptions should not block the rest of the app.
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    load();
    const timer = window.setInterval(load, 10000);
    return () => window.clearInterval(timer);
  }, [user, load]);

  const openNotification = async (item) => {
    if (!item.read_at) {
      try { await api.readNotification(item.id); } catch { /* refresh will reconcile unread count */ }
      setItems((current) => current.map((notification) => notification.id === item.id
        ? { ...notification, read_at: new Date().toISOString() } : notification));
      setUnread((count) => Math.max(0, count - 1));
    }
    setOpen(false);
    if (!user) return;
    if (item.kind === 'chat_message' && item.booking_id && ['customer', 'driver'].includes(user.role)) {
      navigate(`${homePath(user.role)}?chat=${item.booking_id}`);
    } else {
      navigate(homePath(user.role));
    }
  };

  const readAll = async () => {
    try {
      await api.readAllNotifications();
      setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })));
      setUnread(0);
    } catch {
      await load();
    }
  };

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button" onClick={() => { setOpen((value) => !value); if (!open) load(); }}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-lg text-slate-600 hover:bg-slate-100"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}
      >
        🔔
        {unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <>
          <button type="button" aria-label="বন্ধ করুন" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <section className="absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div><h2 className="font-bold text-slate-800">Notifications</h2><p className="text-xs text-slate-500">{unread} টি অপঠিত</p></div>
              {unread > 0 && <button type="button" onClick={readAll} className="text-xs font-semibold text-brand-700 hover:underline">সব পড়া</button>}
            </header>
            <div className="max-h-[65vh] divide-y divide-slate-100 overflow-y-auto">
              {items.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">এখনো কোনো notification নেই।</p>
                : items.map((item) => (
                  <button key={item.id} type="button" onClick={() => openNotification(item)} className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${item.read_at ? 'bg-white' : 'bg-brand-50/60'}`}>
                    <span className="flex items-start gap-2">
                      {!item.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-800">{item.title}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-600">{item.body}</span>
                        <time className="mt-1 block text-[10px] text-slate-400">{dateLabel(item.created_at)}</time>
                      </span>
                    </span>
                  </button>
                ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
