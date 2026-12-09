import { useState } from 'react';
import { api, mediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, Field, Spinner } from '../components/ui.jsx';

export default function AccountSettings() {
  const { user, updateUser, changePassword } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    username: user.username || '', first_name: user.first_name || '', last_name: user.last_name || '',
    email: user.email || '', phone: user.phone || '',
  });
  const [password, setPassword] = useState({ current_password: '', new_password: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [changing, setChanging] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateMe(form);
      updateUser(updated);
      toast('Account profile আপডেট হয়েছে', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setSaving(false); }
  };

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    try {
      const updated = await api.uploadProfilePhoto(file);
      updateUser(updated);
      toast('Profile image আপডেট হয়েছে', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setPhotoBusy(false); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (password.new_password !== password.confirm) return toast('নতুন password দুটি মিলছে না', 'error');
    setChanging(true);
    try {
      await changePassword({ current_password: password.current_password, new_password: password.new_password });
      setPassword({ current_password: '', new_password: '', confirm: '' });
      toast('Password পরিবর্তন হয়েছে', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setChanging(false); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <p className="text-sm font-semibold text-brand-700">Account settings</p>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-900">প্রোফাইল ও নিরাপত্তা</h1>
        <p className="mt-1 text-sm text-slate-500">নাম, যোগাযোগের তথ্য, ছবি ও password এখান থেকে বদলান।</p>
      </div>

      <section className="card flex flex-wrap items-center gap-5 p-6">
        <Avatar src={mediaUrl(user.profile_image)} name={user.username} className="h-20 w-20 rounded-2xl text-xl" />
        <div className="flex-1">
          <p className="font-bold text-slate-800">Profile image</p>
          <p className="mt-1 text-xs text-slate-500">JPG, PNG বা WEBP · সর্বোচ্চ ২ MB</p>
          <label className="btn-ghost mt-3 inline-flex cursor-pointer !py-2 text-sm">
            {photoBusy && <Spinner />} ছবি আপলোড করুন
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={photoBusy} onChange={uploadPhoto} />
          </label>
        </div>
      </section>

      <form className="card space-y-5 p-6" onSubmit={save}>
        <h2 className="text-lg font-bold text-slate-800">ব্যক্তিগত তথ্য</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="প্রথম নাম"><input className="input" value={form.first_name} onChange={e => setForm({...form, first_name:e.target.value})} /></Field>
          <Field label="শেষ নাম"><input className="input" value={form.last_name} onChange={e => setForm({...form, last_name:e.target.value})} /></Field>
          <Field label="ইউজারনেম"><input className="input" required value={form.username} onChange={e => setForm({...form, username:e.target.value})} /></Field>
          <Field label="ইমেইল"><input className="input" type="email" value={form.email} onChange={e => setForm({...form, email:e.target.value})} /></Field>
          <Field label="ফোন"><input className="input" value={form.phone} onChange={e => setForm({...form, phone:e.target.value})} /></Field>
        </div>
        <button className="btn-primary" disabled={saving}>{saving && <Spinner />} তথ্য সংরক্ষণ করুন</button>
      </form>

      <form className="card space-y-5 p-6" onSubmit={savePassword}>
        <div>
          <h2 className="text-lg font-bold text-slate-800">Password পরিবর্তন</h2>
          <p className="mt-1 text-sm text-slate-500">নতুন password কমপক্ষে ৮ অক্ষরের হতে হবে।</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="বর্তমান password"><input className="input" type="password" autoComplete="current-password" required value={password.current_password} onChange={e => setPassword({...password,current_password:e.target.value})} /></Field>
          <span />
          <Field label="নতুন password"><input className="input" type="password" autoComplete="new-password" required minLength={8} value={password.new_password} onChange={e => setPassword({...password,new_password:e.target.value})} /></Field>
          <Field label="নতুন password আবার লিখুন"><input className="input" type="password" autoComplete="new-password" required minLength={8} value={password.confirm} onChange={e => setPassword({...password,confirm:e.target.value})} /></Field>
        </div>
        <button className="btn-primary" disabled={changing}>{changing && <Spinner />} Password বদলান</button>
      </form>
    </div>
  );
}
