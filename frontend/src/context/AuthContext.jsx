import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // page refresh-এর পরে token থাকলে /auth/me দিয়ে session ফিরিয়ে আনা
  useEffect(() => {
    let alive = true;
    const onLogout = () => alive && setUser(null);
    window.addEventListener('dm:logout', onLogout);

    (async () => {
      if (tokenStore.get()) {
        try {
          const me = await api.me();
          if (alive) setUser(me);
        } catch {
          tokenStore.clear();
        }
      }
      if (alive) setLoading(false);
    })();

    return () => {
      alive = false;
      window.removeEventListener('dm:logout', onLogout);
    };
  }, []);

  const login = useCallback(async (username, password, portalRole) => {
    const data = await api.login(username, password, portalRole);
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api.register(payload);
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* token আগেই অবৈধ হলেও লগআউট চালিয়ে যাই */
    }
    tokenStore.clear();
    setUser(null);
  }, []);

  const updateUser = useCallback((updated) => setUser(updated), []);
  const changePassword = useCallback(async (body) => {
    const data = await api.changePassword(body);
    tokenStore.set(data.token);
    return data;
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, updateUser, changePassword }),
    [user, loading, login, register, logout, updateUser, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
