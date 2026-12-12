import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';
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
  fetchPairwiseDebts,
  fetchSimplifiedDebts,
} from '../settlements/settlementsApi.js';
import { addGroupMember, fetchGroupDetails } from './groupsApi.js';

export function GroupDetailPage() {
  const { groupId } = useParams();
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [pairwiseDebts, setPairwiseDebts] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Screen view: 'overview' | 'add-expense' | 'details' | 'settle'
  const [view, setView] = useState('overview');
  const [showMembers, setShowMembers] = useState(false);
  const [settlingIdx, setSettlingIdx] = useState(null);

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberError, setMemberError] = useState('');
  const [adding, setAdding] = useState(false);

  function refreshFinancials() {
    return Promise.all([
      fetchGroupExpenses(groupId),
      fetchGroupBalances(groupId),
      fetchSimplifiedDebts(groupId),
      fetchPairwiseDebts(groupId),
      fetchGroupSettlements(groupId),
    ]).then(([expData, balData, simpData, pairData, setData]) => {
      setExpenses(expData.expenses);
      setBalances(balData.balances);
      setTransfers(simpData.transfers);
      setPairwiseDebts(pairData.pairs);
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
      fetchPairwiseDebts(groupId),
      fetchGroupSettlements(groupId),
    ])
      .then(([groupData, expData, balData, simpData, pairData, setData]) => {
        setGroup(groupData.group);
        setMembers(groupData.members);
        setExpenses(expData.expenses);
        setBalances(balData.balances);
        setTransfers(simpData.transfers);
        setPairwiseDebts(pairData.pairs);
        setSettlements(setData.settlements);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setView('overview');
    loadAll();
  }, [groupId]);

  async function handleAddMember(e) {
    e.preventDefault();
    setMemberError('');
    setAdding(true);
    try {
      const data = await addGroupMember(groupId, {
        displayName: memberName,
        email: memberEmail,
      });
      setMembers((prev) => [...prev, data.member]);
      setMemberName('');
      setMemberEmail('');
      const balData = await fetchGroupBalances(groupId);
      setBalances(balData.balances);
    } catch (err) {
      setMemberError(err.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleQuickSettle(transfer, idx) {
    setSettlingIdx(idx);
    try {
      await createGroupSettlement(groupId, {
        fromMemberId: transfer.fromMemberId,
        toMemberId: transfer.toMemberId,
        amountPaise: transfer.amountPaise,
        idempotencyKey: crypto.randomUUID(),
      });
      await refreshFinancials();
    } finally {
      setSettlingIdx(null);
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

  if (view === 'add-expense') {
    return (
      <div className="card">
        <AddExpenseForm
          groupId={groupId}
          members={members}
          currentMemberId={group.member_id}
          onExpenseAdded={async () => {
            await refreshFinancials();
            setView('overview');
          }}
          onBack={() => setView('overview')}
        />
      </div>
    );
  }

  if (view === 'details') {
    return (
      <div className="card">
        <BalancesPanel
          balances={balances}
          expenses={expenses}
          pairwiseDebts={pairwiseDebts}
          onBack={() => setView('overview')}
        />
      </div>
    );
  }

  if (view === 'settle') {
    return (
      <div className="card">
        <SettleUpForm
          groupId={groupId}
          members={members}
          currentMemberId={group.member_id}
          onSettled={async () => {
            await refreshFinancials();
            setView('overview');
          }}
        />
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%', marginTop: '0.5rem' }}
          onClick={() => setView('overview')}
        >
          Back
        </button>
      </div>
    );
  }

  return (
    <div>
      <p style={{ marginBottom: '0.5rem' }}>
        <Link to="/groups" style={{ color: 'var(--muted)', textDecoration: 'none' }}>
          &larr; All groups
        </Link>
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1rem' }}>
        <div>
          <h1 style={{ margin: '0 0 0.25rem' }}>{group.name}</h1>
          <div style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
            {members.map((m) => m.display_name).join(' · ')}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowMembers((v) => !v)}
        >
          {showMembers ? 'Hide members' : 'Members'}
        </button>
      </div>

      {showMembers && (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Members ({members.length})</h3>
          <ul style={{ paddingLeft: '1.25rem', marginBottom: '1rem' }}>
            {members.map((m) => (
              <li key={m.id} style={{ marginBottom: '0.35rem' }}>
                <strong>{m.display_name}</strong>{' '}
                <span style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
                  ({m.email ? m.email : 'no account yet'}) — {m.role}
                </span>
              </li>
            ))}
          </ul>

          {group.role === 'admin' && (
            <form onSubmit={handleAddMember}>
              <h4 style={{ margin: '0 0 0.5rem' }}>Add friend</h4>
              {memberError && <div className="error-banner">{memberError}</div>}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="Friend's name (e.g. Rohan)"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  style={{
                    flex: '1 1 150px',
                    padding: '0.6rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                  }}
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  style={{
                    flex: '1 1 180px',
                    padding: '0.6rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                  }}
                />
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={adding}
                  style={{ width: 'auto' }}
                >
                  {adding ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <button
        type="button"
        className="btn btn-primary"
        style={{ marginBottom: '1rem' }}
        onClick={() => setView('add-expense')}
      >
        + Add an expense
      </button>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>All Expenses</h3>
        <ExpenseList expenses={expenses} />
      </section>

      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>How to Settle Up</h3>
          {members.length >= 2 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setView('settle')}
            >
              Custom settle
            </button>
          )}
        </div>

        {transfers.length === 0 ? (
          <p style={{ color: 'var(--muted)', margin: '0.5rem 0' }}>All settled up!</p>
        ) : (
          <div>
            {transfers.map((t, idx) => (
              <div key={`${t.fromMemberId}-${t.toMemberId}`} className="row-item">
                <span>
                  {t.fromName} &rarr; {t.toName}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <strong>
                    <MoneyDisplay paise={t.amountPaise} />
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={settlingIdx === idx}
                    onClick={() => handleQuickSettle(t, idx)}
                  >
                    {settlingIdx === idx ? 'Settling...' : 'Settle'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%', marginTop: '0.75rem' }}
          onClick={() => setView('details')}
        >
          See details
        </button>
      </section>

      {settlements.length > 0 && (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Recorded Settlements</h3>
          <SettlementList settlements={settlements} />
        </section>
      )}
    </div>
  );
}
