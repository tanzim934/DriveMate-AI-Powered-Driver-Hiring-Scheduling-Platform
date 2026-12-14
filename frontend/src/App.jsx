import { Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { homePath } from './lib/format.js';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import CustomerDashboard from './pages/customer/CustomerDashboard.jsx';
import DriverDashboard from './pages/driver/DriverDashboard.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AccountSettings from './pages/AccountSettings.jsx';

export default function App() {
  const { user, loading } = useAuth();

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route
            path="/login"
            element={loading ? null : user ? <Navigate to={homePath(user.role)} replace /> : <Login />}
          />
          <Route
            path="/login/:role"
            element={loading ? null : user ? <Navigate to={homePath(user.role)} replace /> : <Login />}
          />
          <Route
            path="/register"
            element={loading ? null : user ? <Navigate to={homePath(user.role)} replace /> : <Register />}
          />
          <Route
            path="/customer"
            element={
              <ProtectedRoute roles={['customer']}>
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver"
            element={
              <ProtectedRoute roles={['driver']}>
                <DriverDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/profile" element={<ProtectedRoute><AccountSettings /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} DriveMate · AI-powered ড্রাইভার সার্ভিস
      </footer>
    </div>
  );
}
