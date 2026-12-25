import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  const [searchParams] = useSearchParams();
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const moreMenuRef = useRef(null);

  const [settlingIdx, setSettlingIdx] = useState(null);
  const [expenseError, setExpenseError] = useState('');
  const [toast, setToast] = useState(null);

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberError, setMemberError] = useState('');
  const [adding, setAdding] = useState(false);

  const [confirmDeleteName, setConfirmDeleteName] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  function showToast(message, type = 'success') {
    setToast({ message, type });
  }

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    function handleOutside(e) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [moreMenuOpen]);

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
    const action = searchParams.get('action');
    if (action === 'add-expense' || action === 'settle') {
      setView(action);
    } else {
      setView('overview');
    }
    loadAll();
  }, [groupId, searchParams]);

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
      showToast(`Added ${data.member.display_name}`);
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
      showToast('Settlement recorded');
    } catch (err) {
      showToast(err.message, 'error');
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
      navigate('/groups', { replace: true });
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
      showToast(`Removed ${member.display_name}`);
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
      showToast('Expense deleted');
    } catch (err) {
      setExpenseError(err.message);
    }
  }

  if (loading) return <p className="hint-text">Loading group...</p>;
  if (error) {
    return (
      <div>
        <div className="error-banner">{error}</div>
        <Link className="back-link" to="/groups">
          &larr; All groups
        </Link>
      </div>
    );
  }

  const myBalance = balances.find((b) => String(b.memberId) === String(group.member_id));
  const myNetPaise = myBalance ? Number(myBalance.netPaise) : 0;
  const hasFinancialHistory = expenses.length > 0 || settlements.length > 0;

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
            showToast('Expense added');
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
            showToast('Expense updated');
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
            showToast('Settlement recorded');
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
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}
        >
          {toast.message}
        </div>
      )}

      <Link className="back-link" to="/groups">
        &larr; All groups
      </Link>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 style={{ margin: '0 0 0.35rem', wordBreak: 'break-word' }}>{group.name}</h1>

          <div className="avatar-dots" style={{ alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
            {members.map((m) => (
              <span
                key={m.id}
                className="chip"
                style={{ padding: '0.15rem 0.55rem', fontSize: '0.82rem' }}
              >
                <span className="avatar-dot" style={{ width: '18px', height: '18px', fontSize: '0.68rem' }}>
                  {m.display_name.charAt(0).toUpperCase()}
                </span>
                {m.display_name}
              </span>
            ))}
          </div>

          <div style={{ marginTop: '0.5rem', fontSize: '0.95rem', fontWeight: 600 }}>
            {myNetPaise > 0 ? (
              <span style={{ color: 'var(--success)' }}>
                You are owed <MoneyDisplay paise={myNetPaise} />
              </span>
            ) : myNetPaise < 0 ? (
              <span style={{ color: 'var(--danger)' }}>
                You owe <MoneyDisplay paise={Math.abs(myNetPaise)} />
              </span>
            ) : hasFinancialHistory ? (
              <span className="hint-text">You are settled up</span>
            ) : (
              <span className="hint-text">No expenses recorded yet</span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowMembers((v) => !v)}
          >
            {showMembers ? 'Hide members' : 'Members'}
          </button>

          {group.role === 'admin' && (
            <div className="profile-menu" ref={moreMenuRef}>
              <button
                type="button"
                className="btn btn-secondary btn-sm icon-btn"
                aria-label="Group options"
                aria-expanded={moreMenuOpen}
                onClick={() => setMoreMenuOpen((o) => !o)}
              >
                <span aria-hidden="true">&#8943;</span>
              </button>
              {moreMenuOpen && (
                <div className="profile-dropdown">
                  <button
                    type="button"
                    className="dropdown-item danger"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setConfirmDeleteName('');
                      setDeleteError('');
                      setShowDeleteModal(true);
                    }}
                  >
                    Delete group...
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showDeleteModal && group.role === 'admin' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-group-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setShowDeleteModal(false);
          }}
        >
          <div className="modal-card">
            <h2 id="delete-group-title" style={{ marginTop: 0, color: 'var(--danger)' }}>
              Delete group permanently
            </h2>
            <p className="hint-text" style={{ marginBottom: '1rem' }}>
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
                  autoFocus
                  value={confirmDeleteName}
                  onChange={(e) => setConfirmDeleteName(e.target.value)}
                  placeholder={group.name}
                />
              </div>
              <div style={{ display: 'grid', gap: '0.5rem' }}>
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
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={deleting}
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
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
                  <span className="hint-text" style={{ fontSize: '0.88rem' }}>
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
                    minWidth: 0,
                    padding: '0.6rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    background: 'var(--surface)',
                    color: 'var(--text)',
                  }}
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  style={{
                    flex: '1 1 180px',
                    minWidth: 0,
                    padding: '0.6rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    background: 'var(--surface)',
                    color: 'var(--text)',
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

      {hasFinancialHistory && (
        <section className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.5rem',
              gap: '0.5rem',
            }}
          >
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
            <p className="hint-text" style={{ margin: '0.5rem 0' }}>
              All settled up!
            </p>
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
      )}

      {settlements.length > 0 && (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Recorded Settlements</h3>
          <SettlementList settlements={settlements} />
        </section>
      )}
    </div>
  );
}
