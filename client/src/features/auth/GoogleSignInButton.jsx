import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup } from 'firebase/auth';
import { useAuth } from './AuthContext.jsx';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

function getFirebaseClientAuth() {
  const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  return getAuth(app);
}

export function GoogleSignInButton({ mode = 'register', onError }) {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [pendingToken, setPendingToken] = useState(null);
  const [linkPassword, setLinkPassword] = useState('');
  const [linking, setLinking] = useState(false);

  async function handleGoogleClick() {
    onError?.('');
    setLoading(true);
    try {
      const auth = getFirebaseClientAuth();
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const idToken = await result.user.getIdToken();

      try {
        await loginWithGoogle({ idToken, mode });
        navigate('/groups', { replace: true });
      } catch (err) {
        if (err.code === 'LINK_ACCOUNT_PASSWORD_REQUIRED') {
          setPendingToken(idToken);
        }
        onError?.(err.message);
      }
    } catch (err) {
      if (err.code !== 'auth/popup-closed-by-user') {
        onError?.(err.message || 'Google sign-in failed');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLinkSubmit(e) {
    e.preventDefault();
    onError?.('');
    setLinking(true);
    try {
      await loginWithGoogle({ idToken: pendingToken, password: linkPassword, mode });
      navigate('/groups', { replace: true });
    } catch (err) {
      onError?.(err.message);
    } finally {
      setLinking(false);
    }
  }

  if (!isFirebaseConfigured) {
    return null;
  }

  return (
    <div style={{ marginTop: '1rem' }}>
      <div
        style={{
          textAlign: 'center',
          color: 'var(--muted)',
          fontSize: '0.85rem',
          marginBottom: '0.75rem',
        }}
      >
        or
      </div>
      <button
        type="button"
        className="btn btn-secondary"
        style={{ width: '100%' }}
        disabled={loading}
        onClick={handleGoogleClick}
      >
        {loading ? 'Signing in...' : 'Sign in with Google'}
      </button>

      {pendingToken && (
        <form onSubmit={handleLinkSubmit} style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="link-google-pw">Enter existing password to link Google</label>
            <input
              id="link-google-pw"
              type="password"
              required
              value={linkPassword}
              onChange={(e) => setLinkPassword(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={linking}>
            {linking ? 'Linking...' : 'Confirm & link Google'}
          </button>
        </form>
      )}
    </div>
  );
}
