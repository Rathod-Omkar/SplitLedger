import { useState } from 'react';
import { createGroupExpense } from './expensesApi.js';

function rupeesToPaise(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

function splitEqually(totalPaise, userIds) {
  const base = Math.floor(totalPaise / userIds.length);
  const rem = totalPaise % userIds.length;
  return userIds.map((userId, idx) => ({
    userId,
    sharePaise: base + (idx < rem ? 1 : 0),
  }));
}

export function AddExpenseForm({ groupId, members, currentUserId, onExpenseAdded }) {
  const [description, setDescription] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paidBy, setPaidBy] = useState(String(currentUserId));
  const [splitMode, setSplitMode] = useState('equal');
  const [selectedIds, setSelectedIds] = useState(() => members.map((m) => String(m.id)));
  const [exactRupees, setExactRupees] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
          userId: String(m.id),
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
        paidBy,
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
      <h2 style={{ marginTop: 0 }}>Add expense</h2>
      {error && <div className="error-banner">{error}</div>}

      <div className="form-group">
        <label htmlFor="exp-desc">Description</label>
        <input
          id="exp-desc"
          type="text"
          required
          placeholder="e.g. Dinner, Cab, Groceries"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ flex: '1 1 150px' }}>
          <label htmlFor="exp-amount">Amount (₹)</label>
          <input
            id="exp-amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />
        </div>

        <div className="form-group" style={{ flex: '1 1 180px' }}>
          <label htmlFor="exp-paid-by">Paid by</label>
          <select
            id="exp-paid-by"
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
            style={{
              padding: '0.6rem 0.75rem',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '1rem',
            }}
          >
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.75rem' }}>
        <label>
          <input
            type="radio"
            name="splitMode"
            checked={splitMode === 'equal'}
            onChange={() => setSplitMode('equal')}
          />{' '}
          Split equally
        </label>
        <label>
          <input
            type="radio"
            name="splitMode"
            checked={splitMode === 'exact'}
            onChange={() => setSplitMode('exact')}
          />{' '}
          Exact amounts
        </label>
      </div>

      {splitMode === 'equal' ? (
        <div style={{ marginBottom: '1rem' }}>
          {members.map((m) => (
            <label key={m.id} style={{ display: 'block', marginBottom: '0.35rem' }}>
              <input
                type="checkbox"
                checked={selectedIds.includes(String(m.id))}
                onChange={() => toggleMember(String(m.id))}
              />{' '}
              {m.name}
            </label>
          ))}
        </div>
      ) : (
        <div style={{ marginBottom: '1rem', display: 'grid', gap: '0.5rem' }}>
          {members.map((m) => (
            <div
              key={m.id}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <span>{m.name}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={exactRupees[m.id] ?? ''}
                onChange={(e) =>
                  setExactRupees((prev) => ({ ...prev, [m.id]: e.target.value }))
                }
                style={{
                  width: '120px',
                  padding: '0.4rem 0.6rem',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                }}
              />
            </div>
          ))}
        </div>
      )}

      <button className="btn btn-primary" type="submit" disabled={submitting}>
        {submitting ? 'Saving...' : 'Add expense'}
      </button>
    </form>
  );
}
