import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { addGroupMember, createGroup, fetchGroups, fetchRecentActivity } from './groupsApi.js';

function TornBillEmptyIllustration() {
  return (
    <svg
      width="112"
      height="68"
      viewBox="0 0 112 68"
      fill="none"
      aria-hidden="true"
    >
      {/* Left torn half */}
      <g transform="rotate(-7 28 34)">
        <path
          d="M10 10h34l-3 9 5 8-4 10 5 9-3 12H10V10z"
          fill="var(--bg)"
          stroke="var(--border)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M17 22h18M17 31h13M17 40h16" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      {/* Right torn half */}
      <g transform="rotate(7 84 34)">
        <path
          d="M66 10h34v48H65l3-12-5-9 4-10-5-8 4-9z"
          fill="var(--bg)"
          stroke="var(--primary)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M74 22h18M76 31h14M74 42h18" stroke="var(--primary)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function GroupsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [friendInput, setFriendInput] = useState('');
  const [friendNames, setFriendNames] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.all([fetchGroups(), fetchRecentActivity()])
      .then(([grpData, actData]) => {
        setGroups(grpData.groups);
        setActivity(actData.activity || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  function openCreateModal() {
    setError('');
    setName('');
    setFriendInput('');
    setFriendNames([]);
    setShowCreateModal(true);
  }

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

  const firstName = user?.name?.split(' ')[0] || 'there';
  let totalYouOwe = 0;
  let totalOwedToYou = 0;
  for (const g of groups) {
    const net = Number(g.net_paise || 0);
    if (net < 0) totalYouOwe += Math.abs(net);
    if (net > 0) totalOwedToYou += net;
  }
  const allSettled = totalYouOwe === 0 && totalOwedToYou === 0;
  const firstGroupId = groups[0]?.id;

  return (
    <div>
      {error && !showCreateModal && <div className="error-banner">{error}</div>}

      <p style={{ margin: '0 0 0.75rem', fontWeight: 600, fontSize: '1.05rem' }}>
        {allSettled
          ? `Hi ${firstName}, you're all settled up`
          : `Hi ${firstName}, here's where things stand`}
      </p>

      <div className="summary-strip">
        <div className="summary-card">
          <div className="summary-label">You owe</div>
          <div
            className="summary-value mono-amount"
            style={{ color: totalYouOwe > 0 ? 'var(--danger)' : 'var(--muted)' }}
          >
            <MoneyDisplay paise={totalYouOwe} />
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-label">You&apos;re owed</div>
          <div
            className="summary-value mono-amount"
            style={{ color: totalOwedToYou > 0 ? 'var(--primary)' : 'var(--muted)' }}
          >
            <MoneyDisplay paise={totalOwedToYou} />
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-label">Active groups</div>
          <div className="summary-value mono-amount">{groups.length}</div>
        </div>
      </div>

      <div className="quick-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ width: 'auto' }}
          onClick={openCreateModal}
        >
          + New group
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!firstGroupId}
          title={firstGroupId ? 'Add an expense to your latest group' : 'Create a group first'}
          onClick={() => navigate(`/groups/${firstGroupId}?action=add-expense`)}
        >
          Add expense
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!firstGroupId}
          title={firstGroupId ? 'Record a settlement in your latest group' : 'Create a group first'}
          onClick={() => navigate(`/groups/${firstGroupId}?action=settle`)}
        >
          Settle up
        </button>
      </div>

      <div className="receipt">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: '0.5rem',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Your Groups</h1>
          <span className="hint-text" style={{ fontSize: '0.8rem', fontFamily: 'monospace' }}>
            LEDGER RECEIPT
          </span>
        </div>

        {loading ? (
          <p className="hint-text">Loading groups...</p>
        ) : groups.length === 0 ? (
          <div className="empty-state">
            <TornBillEmptyIllustration />
            <div>
              <strong>No groups yet</strong>
              <p className="hint-text" style={{ marginTop: '0.25rem' }}>
                Split trips, rent, or dinners with friends—even if they don&apos;t have an account.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: 'auto' }}
              onClick={openCreateModal}
            >
              Create your first group
            </button>
          </div>
        ) : (
          <div>
            {groups.map((g, idx) => {
              const net = Number(g.net_paise || 0);
              const balanceText =
                net > 0 ? (
                  <span className="mono-amount" style={{ color: 'var(--primary)' }}>
                    +<MoneyDisplay paise={net} />
                  </span>
                ) : net < 0 ? (
                  <span className="mono-amount" style={{ color: 'var(--danger)' }}>
                    <MoneyDisplay paise={net} />
                  </span>
                ) : (
                  <span className="hint-text mono-amount">₹0.00</span>
                );

              return (
                <div key={g.id}>
                  {idx > 0 && <hr />}
                  <Link to={`/groups/${g.id}`} className="receipt-row">
                    <div>
                      <strong style={{ display: 'block' }}>{g.name}</strong>
                      <span className="hint-text" style={{ fontSize: '0.8rem' }}>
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activity.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Recent activity</h2>
          <div>
            {activity.map((item) => {
              const shareText =
                item.myNetPaise > 0 ? (
                  <span style={{ color: 'var(--primary)', fontWeight: 600 }}>
                    you get back <MoneyDisplay paise={item.myNetPaise} />
                  </span>
                ) : item.myNetPaise < 0 ? (
                  <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                    you owe <MoneyDisplay paise={Math.abs(item.myNetPaise)} />
                  </span>
                ) : (
                  <span className="hint-text">settled</span>
                );

              return (
                <Link
                  key={item.expenseId}
                  to={`/groups/${item.groupId}`}
                  className="row-item"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div>
                    <span>
                      <strong>{item.iPaid ? 'You' : item.paidByName}</strong> paid{' '}
                      <span className="mono-amount">
                        <MoneyDisplay paise={item.totalPaise} />
                      </span>{' '}
                      for <strong>{item.description}</strong>
                    </span>
                    <div className="hint-text" style={{ fontSize: '0.82rem' }}>
                      {item.groupName}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.9rem' }}>{shareText}</div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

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
