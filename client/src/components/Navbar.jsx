import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

export function Navbar() {
  const { user, logout } = useAuth();
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');

  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [dark]);

  return (
    <header className="navbar">
      <Link className="navbar-brand" to={user ? '/groups' : '/login'}>
        SplitLedger
      </Link>
      <nav className="navbar-actions">
        {user ? (
          <>
            <Link className="nav-item" to="/groups">
              Groups
            </Link>
            <button
              type="button"
              className="nav-item"
              onClick={() => setDark((d) => !d)}
            >
              {dark ? 'Light mode' : 'Dark mode'}
            </button>
            <Link className="nav-item" to="/profile">
              {user.name}
            </Link>
            <button className="btn btn-secondary btn-sm" type="button" onClick={logout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="nav-item"
              onClick={() => setDark((d) => !d)}
            >
              {dark ? 'Light mode' : 'Dark mode'}
            </button>
            <Link className="nav-item" to="/login">
              Log in
            </Link>
            <Link className="nav-item" to="/register">
              Sign up
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
