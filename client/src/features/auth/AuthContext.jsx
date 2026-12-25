import { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import {
  fetchCurrentUser,
  googleLoginUser,
  loginUser,
  logoutUser,
  registerUser,
  updateProfileName,
} from './authApi.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);

  useEffect(() => {
    const slowTimer = setTimeout(() => setWakingUp(true), 2000);

    // Ping /api/health immediately to wake sleeping free-tier servers
    apiFetch('/api/health', { timeoutMs: 25000, retries: 2 }).catch(() => null);

    fetchCurrentUser()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => {
        clearTimeout(slowTimer);
        setWakingUp(false);
        setLoading(false);
      });

    return () => clearTimeout(slowTimer);
  }, []);

  async function register(credentials) {
    const data = await registerUser(credentials);
    setUser(data.user);
    return data.user;
  }

  async function login(credentials) {
    const data = await loginUser(credentials);
    setUser(data.user);
    return data.user;
  }

  async function loginWithGoogle(payload) {
    const data = await googleLoginUser(payload);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    await logoutUser();
    setUser(null);
  }

  async function updateName(name) {
    const data = await updateProfileName(name);
    setUser(data.user);
    return data.user;
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, wakingUp, register, login, loginWithGoogle, logout, updateName }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
