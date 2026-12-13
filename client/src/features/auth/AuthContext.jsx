import { createContext, useContext, useEffect, useState } from 'react';
import { fetchCurrentUser, googleLoginUser, loginUser, logoutUser, registerUser } from './authApi.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCurrentUser()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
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

  return (
    <AuthContext.Provider value={{ user, loading, register, login, loginWithGoogle, logout }}>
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
