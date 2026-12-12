import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createGroup, fetchGroups } from './groupsApi.js';

export function GroupsPage() {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchGroups()
      .then((data) => setGroups(data.groups))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const data = await createGroup(name);
      setGroups((prev) => [data.group, ...prev]);
      setName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div>
      <h1>Your Groups</h1>
      {error && <div className="error-banner">{error}</div>}

      <div className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <form onSubmit={handleCreate} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="New group name (e.g. Goa Trip)"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{
              flex: '1 1 220px',
              padding: '0.6rem 0.75rem',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '1rem',
            }}
          />
          <button
            className="btn btn-primary"
            type="submit"
            disabled={creating}
            style={{ width: 'auto' }}
          >
            {creating ? 'Creating...' : 'Create group'}
          </button>
        </form>
      </div>

      {loading ? (
        <p>Loading groups...</p>
      ) : groups.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>No groups yet. Create your first group above.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {groups.map((g) => (
            <Link
              key={g.id}
              to={`/groups/${g.id}`}
              className="card"
              style={{
                maxWidth: '100%',
                margin: 0,
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <strong>{g.name}</strong>
              <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>{g.role}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
