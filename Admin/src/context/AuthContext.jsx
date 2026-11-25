import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { fetchMe, loginAdmin } from '../api/adminApi';
import { getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const token = getStoredToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const me = await fetchMe();
        if (me?.role !== 'admin' || me?.isActive === false) {
          logout();
        } else if (active) {
          setUser(me);
        }
      } catch {
        logout();
      } finally {
        if (active) setLoading(false);
      }
    }
    bootstrap();

    const onUnauthorized = () => logout();
    window.addEventListener('admin:unauthorized', onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('admin:unauthorized', onUnauthorized);
    };
  }, [logout]);

  const login = useCallback(async (identifier, password) => {
    const { user: loggedInUser, token } = await loginAdmin(identifier, password);
    if (!loggedInUser || loggedInUser.role !== 'admin') {
      throw new Error('Access denied: This account does not have admin privileges.');
    }
    if (loggedInUser.isActive === false) {
      throw new Error('This admin account is suspended.');
    }
    setStoredToken(token);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
