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

  const allSelected = members.length > 0 && selectedIds.length === members.length;

  function handleSelectAllToggle() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(members.map((m) => String(m.id)));
    }
  }

  const totalPaise = rupeesToPaise(amountRupees);
  const exactSplits = members.map((m) => ({
    memberId: String(m.id),
    sharePaise: Math.max(0, Math.round(Number(exactRupees[m.id] || 0) * 100)),
  }));
  const exactSumPaise = exactSplits.reduce((acc, s) => acc + s.sharePaise, 0);
  const exactDiffPaise = (totalPaise ?? 0) - exactSumPaise;

  let disabledReason = '';
  if (!description.trim()) {
    disabledReason = 'Enter an item name';
  } else if (!totalPaise) {
    disabledReason = 'Enter a valid amount';
  } else if (splitMode === 'equal' && selectedIds.length === 0) {
    disabledReason = 'Select at least one person';
  } else if (splitMode === 'exact' && exactDiffPaise > 0) {
    disabledReason = `Assign ${formatRupees(exactDiffPaise)} more to match total`;
  } else if (splitMode === 'exact' && exactDiffPaise < 0) {
    disabledReason = `Reduce splits by ${formatRupees(Math.abs(exactDiffPaise))}`;
  }

  const canSave = !submitting && !disabledReason;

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

    if (disabledReason) {
      setError(disabledReason);
      return;
    }

    const splits =
      splitMode === 'equal' ? splitEqually(totalPaise, selectedIds) : exactSplits;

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
      <div className="tabs" role="tablist" aria-label="Split method">
        <button
          type="button"
          role="tab"
          aria-selected={splitMode === 'equal'}
          className={`tab-btn ${splitMode === 'equal' ? 'active' : ''}`}
          onClick={() => setSplitMode('equal')}
        >
          Equally
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={splitMode === 'exact'}
          className={`tab-btn ${splitMode === 'exact' ? 'active' : ''}`}
          onClick={() => setSplitMode('exact')}
        >
          Exact amounts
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
        <label htmlFor="exp-amount">Amount</label>
        <div className="amount-input-wrap">
          <span className="amount-prefix" aria-hidden="true">
            ₹
          </span>
          <input
            id="exp-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            placeholder="0.00"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />
        </div>
      </div>

      {splitMode === 'equal' ? (
        <div className="form-group">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.4rem',
            }}
          >
            <label style={{ margin: 0 }}>Split between</label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleSelectAllToggle}
            >
              {allSelected ? 'Deselect all' : 'Select all'}
            </button>
          </div>
          <div className="check-grid">
            {members.map((m) => (
              <label key={m.id} className="check-option">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(String(m.id))}
                  onChange={() => toggleMember(String(m.id))}
                />
                <span>{m.display_name}</span>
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
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                }}
              >
                <span>{m.display_name}</span>
                <div className="amount-input-wrap" style={{ width: '145px', flexShrink: 0 }}>
                  <span className="amount-prefix" aria-hidden="true">
                    ₹
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    aria-label={`Amount for ${m.display_name}`}
                    value={exactRupees[m.id] ?? ''}
                    onChange={(e) =>
                      setExactRupees((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                  />
                </div>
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
        {!submitting && disabledReason && (
          <p className="hint-text" style={{ textAlign: 'center' }}>
            {disabledReason}
          </p>
        )}
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back
          </button>
        )}
      </div>
    </form>
  );
}
