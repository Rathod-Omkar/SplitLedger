import { Navigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Loading session...</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Loading session...</p>;
  }

  if (user) {
    return <Navigate to="/groups" replace />;
  }

  return children;
}
