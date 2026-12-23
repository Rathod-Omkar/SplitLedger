import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { addGroupMember, createGroup, fetchGroups } from './groupsApi.js';

export function GroupsPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [friendInput, setFriendInput] = useState('');
  const [friendNames, setFriendNames] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchGroups()
      .then((data) => setGroups(data.groups))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  function handleAddChip() {
    const trimmed = friendInput.trim();
    if (!trimmed) return;
    if (!friendNames.includes(trimmed)) {
      setFriendNames((prev) => [...prev, trimmed]);
    }
    setFriendInput('');
  }

  function handleRemoveChip(target) {
    setFriendNames((prev) => prev.filter((n) => n !== target));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const data = await createGroup(name);
      const groupId = data.group.id;

      // Add any friends listed as chips right after creating the group
      for (const friend of friendNames) {
        await addGroupMember(groupId, { displayName: friend, email: '' });
      }

      navigate(`/groups/${groupId}`);
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  }

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Create a group</h2>
        <form onSubmit={handleCreate}>
          <div className="form-group">
            <label htmlFor="group-name">Group Name</label>
            <input
              id="group-name"
              type="text"
              placeholder="e.g. Trip to Mumbai"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="friend-name">Add Friends (optional)</label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                id="friend-name"
                type="text"
                placeholder="Friend's name (e.g. Rohan)"
                value={friendInput}
                onChange={(e) => setFriendInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddChip();
                  }
                }}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flexShrink: 0 }}
                onClick={handleAddChip}
              >
                Add
              </button>
            </div>
          </div>

          {friendNames.length > 0 && (
            <div className="chip-list">
              {friendNames.map((friend) => (
                <span key={friend} className="chip">
                  {friend}
                  <button
                    type="button"
                    aria-label={`Remove ${friend}`}
                    onClick={() => handleRemoveChip(friend)}
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}

          <button className="btn btn-primary" type="submit" disabled={creating}>
            {creating ? 'Creating...' : 'Create a group'}
          </button>
        </form>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Your Groups</h2>
        {loading ? (
          <p>Loading groups...</p>
        ) : groups.length === 0 ? (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            No groups yet. Create your first group above.
          </p>
        ) : (
          <div>
            {groups.map((g) => (
              <Link
                key={g.id}
                to={`/groups/${g.id}`}
                className="row-item"
                style={{ textDecoration: 'none', color: 'inherit' }}
              >
                <strong>{g.name}</strong>
                <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>{g.role} &rarr;</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
