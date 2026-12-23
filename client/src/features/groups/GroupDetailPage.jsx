import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';
import { AddExpenseForm } from '../expenses/AddExpenseForm.jsx';
import { ExpenseList } from '../expenses/ExpenseList.jsx';
import { deleteGroupExpense, fetchGroupExpenses } from '../expenses/expensesApi.js';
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
import { addGroupMember, deleteGroup, fetchGroupDetails, removeGroupMember } from './groupsApi.js';

export function GroupDetailPage() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [pairwiseDebts, setPairwiseDebts] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Screen view: 'overview' | 'add-expense' | 'edit-expense' | 'details' | 'settle'
  const [view, setView] = useState('overview');
  const [editingExpense, setEditingExpense] = useState(null);
  const [showMembers, setShowMembers] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [settlingIdx, setSettlingIdx] = useState(null);
  const [expenseError, setExpenseError] = useState('');

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberError, setMemberError] = useState('');
  const [adding, setAdding] = useState(false);

  const [confirmDeleteName, setConfirmDeleteName] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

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

  async function handleDeleteGroup(e) {
    e.preventDefault();
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteGroup(groupId, confirmDeleteName);
      navigate('/groups');
    } catch (err) {
      setDeleteError(err.message);
      setDeleting(false);
    }
  }

  async function handleRemoveMember(member) {
    if (!window.confirm(`Remove ${member.display_name} from this group?`)) {
      return;
    }
    setMemberError('');
    try {
      await removeGroupMember(groupId, member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      await refreshFinancials();
    } catch (err) {
      setMemberError(err.message);
    }
  }

  async function handleDeleteExpense(expense) {
    if (!window.confirm(`Delete expense "${expense.description}"?`)) {
      return;
    }
    setExpenseError('');
    try {
      await deleteGroupExpense(groupId, expense.id);
      await refreshFinancials();
    } catch (err) {
      setExpenseError(err.message);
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

  if (view === 'edit-expense' && editingExpense) {
    return (
      <div className="card">
        <AddExpenseForm
          groupId={groupId}
          members={members}
          currentMemberId={group.member_id}
          initialExpense={editingExpense}
          onExpenseAdded={async () => {
            await refreshFinancials();
            setEditingExpense(null);
            setView('overview');
          }}
          onBack={() => {
            setEditingExpense(null);
            setView('overview');
          }}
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '1rem' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 style={{ margin: '0 0 0.25rem', wordBreak: 'break-word' }}>{group.name}</h1>
          <div style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
            {members.map((m) => m.display_name).join(' · ')}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '0.4rem',
            minWidth: '120px',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%', textAlign: 'center' }}
            onClick={() => setShowMembers((v) => !v)}
          >
            {showMembers ? 'Hide members' : 'Members'}
          </button>
          {group.role === 'admin' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{
                width: '100%',
                textAlign: 'center',
                color: 'var(--danger)',
                borderColor: '#fecaca',
              }}
              onClick={() => {
                setShowDelete((v) => !v);
                setConfirmDeleteName('');
                setDeleteError('');
              }}
            >
              {showDelete ? 'Cancel' : 'Delete'}
            </button>
          )}
        </div>
      </div>

      {showDelete && group.role === 'admin' && (
        <section className="card" style={{ borderColor: '#fecaca' }}>
          <h3 style={{ marginTop: 0, color: 'var(--danger)' }}>Delete group permanently</h3>
          <p style={{ fontSize: '0.9rem', color: 'var(--muted)', marginTop: 0 }}>
            This permanently deletes the group and all its expenses, settlements, and ledger
            history. This cannot be undone, and is only allowed when all balances are zero.
          </p>
          {deleteError && <div className="error-banner">{deleteError}</div>}
          <form onSubmit={handleDeleteGroup}>
            <div className="form-group">
              <label htmlFor="confirm-delete-group">
                Type <strong>{group.name}</strong> to confirm
              </label>
              <input
                id="confirm-delete-group"
                type="text"
                value={confirmDeleteName}
                onChange={(e) => setConfirmDeleteName(e.target.value)}
                placeholder={group.name}
              />
            </div>
            <button
              type="submit"
              className="btn"
              disabled={deleting || confirmDeleteName.trim() !== group.name}
              style={{
                width: '100%',
                background: 'var(--danger)',
                color: '#fff',
                opacity: deleting || confirmDeleteName.trim() !== group.name ? 0.5 : 1,
              }}
            >
              {deleting ? 'Deleting...' : 'Delete group permanently'}
            </button>
          </form>
        </section>
      )}

      {showMembers && (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Members ({members.length})</h3>
          {memberError && <div className="error-banner">{memberError}</div>}
          <div style={{ marginBottom: '1rem' }}>
            {members.map((m) => (
              <div key={m.id} className="row-item">
                <div>
                  <strong>{m.display_name}</strong>{' '}
                  <span style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
                    ({m.email ? m.email : 'no account yet'}) — {m.role}
                  </span>
                </div>
                {group.role === 'admin' && String(m.id) !== String(group.member_id) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ color: 'var(--danger)', borderColor: '#fecaca' }}
                    onClick={() => handleRemoveMember(m)}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>

          {group.role === 'admin' && (
            <form onSubmit={handleAddMember}>
              <h4 style={{ margin: '0 0 0.5rem' }}>Add friend</h4>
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
        {expenseError && <div className="error-banner">{expenseError}</div>}
        <ExpenseList
          expenses={expenses}
          isAdmin={group.role === 'admin'}
          currentMemberId={group.member_id}
          onEdit={(exp) => {
            setEditingExpense(exp);
            setView('edit-expense');
          }}
          onDelete={handleDeleteExpense}
        />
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
