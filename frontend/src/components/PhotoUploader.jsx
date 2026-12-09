import { useState } from 'react';
import { api, mediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, Spinner } from './ui.jsx';

const MAX_BYTES = 2 * 1024 * 1024;

// ড্রাইভারের প্রোফাইল ছবি — বাছাই করলেই preview দেখায় ও backend-এ আপলোড করে
export default function PhotoUploader({ photo, onUpdated }) {
  const { user } = useAuth();
  const toast = useToast();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // একই ফাইল আবার বাছাই করা যাবে
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast('শুধু JPG, PNG বা WEBP ছবি চলবে', 'error');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast('ছবি ২ MB-এর বেশি হতে পারবে না', 'error');
      return;
    }

    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      const d = await api.uploadDriverPhoto(file);
      toast('ছবি আপডেট হয়েছে ✅', 'success');
      onUpdated?.(d);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      setPreview(null);
    }
  };

  const src = preview || mediaUrl(photo);

  return (
    <div className="card flex flex-wrap items-center gap-5 p-6">
      <Avatar key={src} src={src} name={user.username} className="h-24 w-24 rounded-2xl text-2xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-semibold text-slate-800">প্রোফাইল ছবি</p>
        <p className="text-xs text-slate-500">JPG, PNG বা WEBP · সর্বোচ্চ ২ MB</p>
        <label
          className={`btn-ghost cursor-pointer !py-2 text-sm ${busy ? 'pointer-events-none opacity-50' : ''}`}
        >
          {busy && <Spinner className="!h-4 !w-4 !border-brand-200 !border-t-brand-700" />}
          📷 ছবি বদলান
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pick} />
        </label>
      </div>
    </div>
  );
}
