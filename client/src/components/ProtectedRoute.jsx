import { Navigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

function SessionLoadingCard({ wakingUp }) {
  return (
    <div className="loading-center" role="status" aria-live="polite" aria-label="Loading">
      <div className="spinner" aria-hidden="true" />
      {wakingUp && (
        <p className="hint-text" style={{ maxWidth: '340px' }}>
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
