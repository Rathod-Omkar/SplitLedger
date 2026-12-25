import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';
import { addGroupMember, createGroup, fetchGroups } from './groupsApi.js';

export function GroupsPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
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

      for (const friend of friendNames) {
        await addGroupMember(groupId, { displayName: friend, email: '' });
      }

      setShowCreateModal(false);
      navigate(`/groups/${groupId}`);
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  }

  return (
    <div>
      {error && !showCreateModal && <div className="error-banner">{error}</div>}

      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '0.75rem',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Your Groups</h1>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ width: 'auto' }}
            onClick={() => {
              setError('');
              setName('');
              setFriendInput('');
              setFriendNames([]);
              setShowCreateModal(true);
            }}
          >
            + New group
          </button>
        </div>

        {loading ? (
          <p className="hint-text">Loading groups...</p>
        ) : groups.length === 0 ? (
          <p className="hint-text">No groups yet. Tap &ldquo;+ New group&rdquo; to start.</p>
        ) : (
          <div>
            {groups.map((g) => {
              const net = Number(g.net_paise || 0);
              const balanceText =
                net > 0 ? (
                  <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                    You are owed <MoneyDisplay paise={net} />
                  </span>
                ) : net < 0 ? (
                  <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                    You owe <MoneyDisplay paise={Math.abs(net)} />
                  </span>
                ) : (
                  <span className="hint-text">Settled up</span>
                );

              return (
                <Link
                  key={g.id}
                  to={`/groups/${g.id}`}
                  className="row-item"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div>
                    <strong style={{ display: 'block' }}>{g.name}</strong>
                    <span className="hint-text" style={{ fontSize: '0.82rem' }}>
                      {g.role}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {balanceText}
                    <span aria-hidden="true" style={{ color: 'var(--muted)' }}>
                      &rarr;
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {showCreateModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-group-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !creating) setShowCreateModal(false);
          }}
        >
          <div className="modal-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.75rem',
              }}
            >
              <h2 id="create-group-title" style={{ margin: 0 }}>
                Create a group
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close modal"
                disabled={creating}
                onClick={() => setShowCreateModal(false)}
              >
                &times;
              </button>
            </div>

            {error && <div className="error-banner">{error}</div>}

            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label htmlFor="group-name">Group Name</label>
                <input
                  id="group-name"
                  type="text"
                  placeholder="e.g. Trip to Mumbai"
                  required
                  minLength={2}
                  autoFocus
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

              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={creating || name.trim().length < 2}
                >
                  {creating ? 'Creating...' : 'Create group'}
                </button>
                {name.trim().length < 2 && (
                  <p className="hint-text" style={{ textAlign: 'center' }}>
                    Enter a group name (at least 2 characters)
                  </p>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
