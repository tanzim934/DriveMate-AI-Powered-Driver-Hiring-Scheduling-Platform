import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homePath } from '../lib/format.js';
import NotificationsBell from './NotificationsBell.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 text-lg font-extrabold">
          <span className="text-brand-700">Drive</span>
          <span className="text-sky-500">Mate</span>
          <span className="ml-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-600">AI-powered</span>
        </Link>

        <nav className="flex items-center gap-3 text-sm">
          {user ? (
            <>
              <NotificationsBell />
              <Link to={homePath(user.role)} className="hidden text-slate-600 hover:text-brand-700 sm:inline">
                ড্যাশবোর্ড
              </Link>
              <Link to="/profile" className="hidden text-slate-500 hover:text-brand-700 sm:inline">👤 {user.username} · প্রোফাইল</Link>
              <button onClick={handleLogout} className="btn-ghost !py-1.5 text-red-500">
                লগআউট
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost !py-2">
                সাইন ইন
              </Link>
              <Link to="/register" className="btn-primary !py-2">
                সাইন আপ
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
