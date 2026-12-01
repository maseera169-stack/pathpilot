import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { authApi } from '../services/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// The server decides the role (it is inside the signed token); the client only mirrors it for routing and display.
const toSession = (d) => (d.student ? { role: 'student', user: d.student } : d.faculty ? { role: 'faculty', user: d.faculty } : null);
export const homeFor = (role) => (role === 'faculty' ? '/faculty' : '/dashboard');

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true); // true until the session check finishes

  // Restores the session after a page refresh by asking the server who we are.
  useEffect(() => {
    authApi.me().then((d) => setSession(toSession(d))).catch(() => setSession(null)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onExpired = () => setSession(null); // route guards then redirect to the right login page
    window.addEventListener('pp:unauthorized', onExpired);
    return () => window.removeEventListener('pp:unauthorized', onExpired);
  }, []);

  const login = useCallback(async (payload) => setSession(toSession(await authApi.login(payload))), []);
  const facultyLogin = useCallback(async (payload) => setSession(toSession(await authApi.facultyLogin(payload))), []);
  const register = useCallback(async (payload) => setSession(toSession(await authApi.register(payload))), []);
  const logout = useCallback(async () => { try { await authApi.logout(); } finally { setSession(null); } }, []);

  // Keeps the header/greeting in sync after the profile is edited.
  const updateStudent = useCallback((patch) => setSession((s) => (s?.role === 'student' ? { ...s, user: { ...s.user, ...patch } } : s)), []);

  const value = useMemo(() => ({
    session, role: session?.role ?? null,
    student: session?.role === 'student' ? session.user : null,
    faculty: session?.role === 'faculty' ? session.user : null,
    loading, login, facultyLogin, register, logout, updateStudent,
  }), [session, loading, login, facultyLogin, register, logout, updateStudent]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
