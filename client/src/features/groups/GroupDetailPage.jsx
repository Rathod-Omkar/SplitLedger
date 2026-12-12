import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { AddExpenseForm } from '../expenses/AddExpenseForm.jsx';
import { ExpenseList } from '../expenses/ExpenseList.jsx';
import { fetchGroupExpenses } from '../expenses/expensesApi.js';
import { BalancesPanel } from '../settlements/BalancesPanel.jsx';
import { SettlementList } from '../settlements/SettlementList.jsx';
import { SettleUpForm } from '../settlements/SettleUpForm.jsx';
import {
  createGroupSettlement,
  fetchGroupBalances,
  fetchGroupSettlements,
  fetchSimplifiedDebts,
} from '../settlements/settlementsApi.js';
import { addGroupMember, fetchGroupDetails } from './groupsApi.js';

export function GroupDetailPage() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberError, setMemberError] = useState('');
  const [adding, setAdding] = useState(false);

  function refreshFinancials() {
    return Promise.all([
      fetchGroupExpenses(groupId),
      fetchGroupBalances(groupId),
      fetchSimplifiedDebts(groupId),
      fetchGroupSettlements(groupId),
    ]).then(([expData, balData, simpData, setData]) => {
      setExpenses(expData.expenses);
      setBalances(balData.balances);
      setTransfers(simpData.transfers);
      setSettlements(setData.settlements);
    });
  }

  function loadAll() {
    setLoading(true);
    setError('');
    Promise.all([
      fetchGroupDetails(groupId),
      fetchGroupExpenses(groupId),
      fetchGroupBalances(groupId),
      fetchSimplifiedDebts(groupId),
      fetchGroupSettlements(groupId),
    ])
      .then(([groupData, expData, balData, simpData, setData]) => {
        setGroup(groupData.group);
        setMembers(groupData.members);
        setExpenses(expData.expenses);
        setBalances(balData.balances);
        setTransfers(simpData.transfers);
        setSettlements(setData.settlements);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadAll();
  }, [groupId]);

  async function handleAddMember(e) {
    e.preventDefault();
    setMemberError('');
    setAdding(true);
    try {
      const data = await addGroupMember(groupId, memberEmail);
      setMembers((prev) => [...prev, data.member]);
      setMemberEmail('');
    } catch (err) {
      setMemberError(err.message);
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <p>Loading group...</p>;
  if (error) {
    return (
      <div>
        <div className="error-banner">{error}</div>
        <Link to="/groups">Back to groups</Link>
      </div>
    );
  }

  return (
    <div>
      <p>
        <Link to="/groups">&larr; All groups</Link>
      </p>
      <h1>{group.name}</h1>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <h2 style={{ marginTop: 0 }}>Members ({members.length})</h2>
        <ul style={{ paddingLeft: '1.25rem', marginBottom: '1rem' }}>
          {members.map((m) => (
            <li key={m.id} style={{ marginBottom: '0.4rem' }}>
              <strong>{m.name}</strong> ({m.email}) —{' '}
              <span style={{ color: 'var(--muted)' }}>{m.role}</span>
            </li>
          ))}
        </ul>

        {group.role === 'admin' && (
          <form onSubmit={handleAddMember}>
            <h3>Add member</h3>
            {memberError && <div className="error-banner">{memberError}</div>}
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <input
                type="email"
                placeholder="Registered user's email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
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
                disabled={adding}
                style={{ width: 'auto' }}
              >
                {adding ? 'Adding...' : 'Add member'}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <h2 style={{ marginTop: 0 }}>Balances</h2>
        <BalancesPanel
          balances={balances}
          transfers={transfers}
          onQuickSettle={async (t) => {
            await createGroupSettlement(groupId, {
              fromUserId: t.fromUserId,
              toUserId: t.toUserId,
              amountPaise: t.amountPaise,
              idempotencyKey: crypto.randomUUID(),
            });
            await refreshFinancials();
          }}
        />
      </section>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <AddExpenseForm
          groupId={groupId}
          members={members}
          currentUserId={user.id}
          onExpenseAdded={refreshFinancials}
        />
      </section>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <SettleUpForm
          groupId={groupId}
          members={members}
          currentUserId={user.id}
          onSettled={refreshFinancials}
        />
      </section>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <h2 style={{ marginTop: 0 }}>Expenses ({expenses.length})</h2>
        <ExpenseList expenses={expenses} />
      </section>

      <section className="card" style={{ maxWidth: '100%', margin: '1rem 0' }}>
        <h2 style={{ marginTop: 0 }}>Settlements ({settlements.length})</h2>
        <SettlementList settlements={settlements} />
      </section>
    </div>
  );
}
