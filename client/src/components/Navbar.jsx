import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

export function Navbar() {
  const { user, logout } = useAuth();

  return (
    <header className="navbar">
      <Link className="navbar-brand" to={user ? '/groups' : '/login'}>
        SplitLedger
      </Link>
      <nav className="navbar-actions">
        {user ? (
          <>
            <span>{user.name}</span>
            <button className="btn btn-secondary" type="button" onClick={logout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/register">Sign up</Link>
          </>
        )}
      </nav>
    </header>
  );
}
