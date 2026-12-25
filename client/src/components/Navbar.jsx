import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

export function Navbar() {
  const { user, logout } = useAuth();
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [dark]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuOpen]);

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
              className="nav-item icon-btn"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Light mode' : 'Dark mode'}
              onClick={() => setDark((d) => !d)}
            >
              <i className={dark ? 'fa-solid fa-sun' : 'fa-solid fa-moon'} aria-hidden="true" />
            </button>
            <div className="profile-menu" ref={menuRef}>
              <button
                type="button"
                className="nav-item icon-btn"
                aria-label="User profile menu"
                aria-expanded={menuOpen}
                title={user.name}
                onClick={() => setMenuOpen((o) => !o)}
              >
                <i className="fa-solid fa-circle-user" style={{ fontSize: '1.25rem' }} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div className="profile-dropdown">
                  <div
                    style={{
                      padding: '0.4rem 0.75rem',
                      fontSize: '0.82rem',
                      color: 'var(--muted)',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    {user.name}
                  </div>
                  <Link
                    className="dropdown-item"
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                  >
                    Profile
                  </Link>
                  <button
                    type="button"
                    className="dropdown-item danger"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              className="nav-item icon-btn"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Light mode' : 'Dark mode'}
              onClick={() => setDark((d) => !d)}
            >
              <i className={dark ? 'fa-solid fa-sun' : 'fa-solid fa-moon'} aria-hidden="true" />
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
