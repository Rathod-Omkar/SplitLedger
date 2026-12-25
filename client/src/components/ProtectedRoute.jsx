import { Navigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

function SessionLoadingCard({ wakingUp }) {
  return (
    <div className="card auth-card" role="status" aria-live="polite">
      <p style={{ margin: 0, fontWeight: 600 }}>Loading SplitLedger...</p>
      {wakingUp && (
        <p className="hint-text" style={{ marginTop: '0.5rem' }}>
          Waking up the server—our free-tier backend sleeps after inactivity and can take
          20–40 seconds on the first visit. Hang tight!
        </p>
      )}
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { user, loading, wakingUp } = useAuth();

  if (loading) {
    return <SessionLoadingCard wakingUp={wakingUp} />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, loading, wakingUp } = useAuth();

  if (loading) {
    return <SessionLoadingCard wakingUp={wakingUp} />;
  }

  if (user) {
    return <Navigate to="/groups" replace />;
  }

  return children;
}
