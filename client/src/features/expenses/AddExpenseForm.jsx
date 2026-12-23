import { useEffect, useState } from 'react';
import { createGroupExpense, editGroupExpense } from './expensesApi.js';

function rupeesToPaise(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

function formatRupees(paise) {
  return `₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function splitEqually(totalPaise, memberIds) {
  const base = Math.floor(totalPaise / memberIds.length);
  const rem = totalPaise % memberIds.length;
  return memberIds.map((memberId, idx) => ({
    memberId,
    sharePaise: base + (idx < rem ? 1 : 0),
  }));
}

function isEqualSplitExpense(expense) {
  if (!expense?.splits?.length) return false;
  const positiveShares = expense.splits
    .map((s) => Number(s.share_paise))
    .filter((n) => n > 0);
  if (positiveShares.length === 0) return false;
  const max = Math.max(...positiveShares);
  const min = Math.min(...positiveShares);
  return max - min <= 1;
}

export function AddExpenseForm({
  groupId,
  members,
  currentMemberId,
  initialExpense = null,
  onExpenseAdded,
  onBack,
}) {
  const isEditing = Boolean(initialExpense);
  const [description, setDescription] = useState(initialExpense?.description ?? '');
  const [amountRupees, setAmountRupees] = useState(
    initialExpense ? (Number(initialExpense.total_paise) / 100).toFixed(2) : ''
  );
  const [paidByMemberId, setPaidByMemberId] = useState(
    String(initialExpense?.paid_by_member_id ?? currentMemberId)
  );
  const [splitMode, setSplitMode] = useState(() =>
    initialExpense ? (isEqualSplitExpense(initialExpense) ? 'equal' : 'exact') : 'equal'
  );
  const [selectedIds, setSelectedIds] = useState(() =>
    initialExpense
      ? initialExpense.splits
          .filter((s) => Number(s.share_paise) > 0)
          .map((s) => String(s.member_id))
      : members.map((m) => String(m.id))
  );
  const [exactRupees, setExactRupees] = useState(() => {
    if (!initialExpense) return {};
    const map = {};
    for (const s of initialExpense.splits) {
      map[s.member_id] = (Number(s.share_paise) / 100).toFixed(2);
    }
    return map;
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!initialExpense) {
      setSelectedIds(members.map((m) => String(m.id)));
    }
  }, [members, initialExpense]);

  function toggleMember(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const totalPaise = rupeesToPaise(amountRupees);
  const exactSplits = members.map((m) => ({
    memberId: String(m.id),
    sharePaise: Math.max(0, Math.round(Number(exactRupees[m.id] || 0) * 100)),
  }));
  const exactSumPaise = exactSplits.reduce((acc, s) => acc + s.sharePaise, 0);
  const exactDiffPaise = (totalPaise ?? 0) - exactSumPaise;

  const canSave =
    !submitting &&
    Boolean(totalPaise) &&
    (splitMode === 'equal' ? selectedIds.length > 0 : exactDiffPaise === 0);

  function handleFillEqualInExact() {
    if (!totalPaise || members.length === 0) return;
    const filled = splitEqually(
      totalPaise,
      members.map((m) => String(m.id))
    );
    const next = {};
    for (const s of filled) {
      next[s.memberId] = (s.sharePaise / 100).toFixed(2);
    }
    setExactRupees(next);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!totalPaise) {
      setError('Enter a valid positive amount');
      return;
    }

    let splits;
    if (splitMode === 'equal') {
      if (selectedIds.length === 0) {
        setError('Select at least one member to split with');
        return;
      }
      splits = splitEqually(totalPaise, selectedIds);
    } else {
      splits = exactSplits;
      if (exactSumPaise !== totalPaise) {
        setError(
          `Exact splits (${formatRupees(exactSumPaise)}) must add up to ${formatRupees(totalPaise)}`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        description,
        totalPaise,
        paidByMemberId,
        splits,
        idempotencyKey: crypto.randomUUID(),
      };
      const data = isEditing
        ? await editGroupExpense(groupId, initialExpense.id, payload)
        : await createGroupExpense(groupId, payload);
      setDescription('');
      setAmountRupees('');
      setExactRupees({});
      onExpenseAdded(data.expense);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0 }}>{isEditing ? 'Edit expense' : 'Add expense'}</h2>
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${splitMode === 'equal' ? 'active' : ''}`}
          onClick={() => setSplitMode('equal')}
        >
          Simple Input
        </button>
        <button
          type="button"
          className={`tab-btn ${splitMode === 'exact' ? 'active' : ''}`}
          onClick={() => setSplitMode('exact')}
        >
          Exact Amounts
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="form-group">
        <label htmlFor="exp-paid-by">Paid by</label>
        <select
          id="exp-paid-by"
          value={paidByMemberId}
          onChange={(e) => setPaidByMemberId(e.target.value)}
        >
          {members.map((m) => (
            <option key={m.id} value={String(m.id)}>
              {m.display_name}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label htmlFor="exp-desc">Item name</label>
        <input
          id="exp-desc"
          type="text"
          required
          placeholder="e.g. Flight ticket, Metro, Dinner"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div className="form-group">
        <label htmlFor="exp-amount">Amount (₹)</label>
        <input
          id="exp-amount"
          type="number"
          step="0.01"
          min="0.01"
          required
          placeholder="0.00"
          value={amountRupees}
          onChange={(e) => setAmountRupees(e.target.value)}
        />
      </div>

      {splitMode === 'equal' ? (
        <div className="form-group">
          <label>For</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
            {members.map((m) => (
              <label key={m.id} style={{ fontWeight: 400, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(String(m.id))}
                  onChange={() => toggleMember(String(m.id))}
                />
                {m.display_name}
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="form-group">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.5rem',
            }}
          >
            <label style={{ margin: 0 }}>Exact split per person</label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!totalPaise}
              onClick={handleFillEqualInExact}
            >
              Split equally
            </button>
          </div>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {members.map((m) => (
              <div
                key={m.id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <span>{m.display_name}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={exactRupees[m.id] ?? ''}
                  onChange={(e) =>
                    setExactRupees((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  style={{ width: '120px' }}
                />
              </div>
            ))}
          </div>
          {totalPaise && (
            <div
              style={{
                marginTop: '0.6rem',
                fontSize: '0.9rem',
                fontWeight: 600,
                color:
                  exactDiffPaise === 0
                    ? 'var(--success)'
                    : exactDiffPaise < 0
                      ? 'var(--danger)'
                      : 'var(--muted)',
              }}
            >
              {exactDiffPaise > 0
                ? `${formatRupees(exactDiffPaise)} left to assign`
                : exactDiffPaise < 0
                  ? `${formatRupees(exactDiffPaise)} over`
                  : 'Exact match'}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gap: '0.5rem', marginTop: '1rem' }}>
        <button className="btn btn-primary" type="submit" disabled={!canSave}>
          {submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Save'}
        </button>
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back
          </button>
        )}
      </div>
    </form>
  );
}
