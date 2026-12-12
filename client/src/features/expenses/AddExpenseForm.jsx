import { useEffect, useState } from 'react';
import { createGroupExpense } from './expensesApi.js';

function rupeesToPaise(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

function splitEqually(totalPaise, memberIds) {
  const base = Math.floor(totalPaise / memberIds.length);
  const rem = totalPaise % memberIds.length;
  return memberIds.map((memberId, idx) => ({
    memberId,
    sharePaise: base + (idx < rem ? 1 : 0),
  }));
}

export function AddExpenseForm({ groupId, members, currentMemberId, onExpenseAdded, onBack }) {
  const [description, setDescription] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState(String(currentMemberId));
  const [splitMode, setSplitMode] = useState('equal');
  const [selectedIds, setSelectedIds] = useState(() => members.map((m) => String(m.id)));
  const [exactRupees, setExactRupees] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedIds(members.map((m) => String(m.id)));
  }, [members]);

  function toggleMember(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const totalPaise = rupeesToPaise(amountRupees);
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
      splits = members
        .map((m) => ({
          memberId: String(m.id),
          sharePaise: Math.round(Number(exactRupees[m.id] || 0) * 100),
        }))
        .filter((s) => s.sharePaise >= 0);

      const sum = splits.reduce((acc, s) => acc + s.sharePaise, 0);
      if (sum !== totalPaise) {
        setError(
          `Exact splits (₹${(sum / 100).toFixed(2)}) must add up to ₹${(totalPaise / 100).toFixed(2)}`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const data = await createGroupExpense(groupId, {
        description,
        totalPaise,
        paidByMemberId,
        splits,
        idempotencyKey,
      });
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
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
          <label>Exact split per person</label>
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
        </div>
      )}

      <div style={{ display: 'grid', gap: '0.5rem', marginTop: '1rem' }}>
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? 'Saving...' : 'Save'}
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
