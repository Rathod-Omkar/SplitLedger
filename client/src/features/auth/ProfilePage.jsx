import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { changePassword } from './authApi.js';

function formatSignInMethod(user) {
  if (user.hasPassword && user.hasGoogle) return 'Email & Password + Google';
  if (user.hasGoogle) return 'Google';
  return 'Email & Password';
}

export function ProfilePage() {
  const { user, updateName } = useAuth();
  const [name, setName] = useState(user.name);
  const [nameMsg, setNameMsg] = useState('');
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  async function handleNameSubmit(e) {
    e.preventDefault();
    setNameMsg('');
    setNameError('');
    setSavingName(true);
    try {
      await updateName(name);
      setNameMsg('Name updated across your profile and groups.');
    } catch (err) {
      setNameError(err.message);
    } finally {
      setSavingName(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setPwMsg('');
    setPwError('');
    if (newPassword.length < 8) {
      setPwError('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match');
      return;
    }

    setSavingPw(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg('Password updated.');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div>
      <p style={{ marginBottom: '0.5rem' }}>
        <Link to="/groups" style={{ color: 'var(--muted)', textDecoration: 'none' }}>
          &larr; Back to groups
        </Link>
      </p>

      <div className="card">
        <h1 style={{ marginTop: 0 }}>Profile</h1>
        <div className="row-item">
          <span style={{ color: 'var(--muted)' }}>Email</span>
          <strong>{user.email}</strong>
        </div>
        <div className="row-item">
          <span style={{ color: 'var(--muted)' }}>Sign-in method</span>
          <strong>{formatSignInMethod(user)}</strong>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Change name</h2>
        {nameError && <div className="error-banner">{nameError}</div>}
        {nameMsg && (
          <p style={{ color: 'var(--success)', fontWeight: 600, marginTop: 0 }}>{nameMsg}</p>
        )}
        <form onSubmit={handleNameSubmit}>
          <div className="form-group">
            <label htmlFor="profile-name">Name</label>
            <input
              id="profile-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={savingName}>
            {savingName ? 'Saving...' : 'Save name'}
          </button>
        </form>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Password</h2>
        {!user.hasPassword ? (
          <p style={{ color: 'var(--muted)', margin: 0 }}>You sign in with Google.</p>
        ) : (
          <form onSubmit={handlePasswordSubmit}>
            {pwError && <div className="error-banner">{pwError}</div>}
            {pwMsg && (
              <p style={{ color: 'var(--success)', fontWeight: 600, marginTop: 0 }}>{pwMsg}</p>
            )}
            <div className="form-group">
              <label htmlFor="curr-pw">Current password</label>
              <input
                id="curr-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
            <div className="form-group">
              <label htmlFor="new-pw">New password</label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            <div className="form-group">
              <label htmlFor="confirm-pw">Confirm new password</label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={savingPw}>
              {savingPw ? 'Updating...' : 'Change password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
