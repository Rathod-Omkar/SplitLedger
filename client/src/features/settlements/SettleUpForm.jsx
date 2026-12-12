import { useState } from 'react';
import { createGroupSettlement } from './settlementsApi.js';

export function SettleUpForm({ groupId, members, currentMemberId, onSettled }) {
  const [fromMemberId, setFromMemberId] = useState(String(currentMemberId));
  const [toMemberId, setToMemberId] = useState(() => {
    const other = members.find((m) => String(m.id) !== String(currentMemberId));
    return other ? String(other.id) : String(currentMemberId);
  });
  const [amountRupees, setAmountRupees] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (members.length < 2) {
    return <p style={{ color: 'var(--muted)' }}>Add another member to record a settlement.</p>;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const num = Number(amountRupees);
    const amountPaise = Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
    if (!amountPaise) {
      setError('Enter a valid positive amount');
      return;
    }
    if (fromMemberId === toMemberId) {
      setError('Payer and receiver must be different');
      return;
    }

    setSubmitting(true);
    try {
      await createGroupSettlement(groupId, {
        fromMemberId,
        toMemberId,
        amountPaise,
        idempotencyKey: crypto.randomUUID(),
      });
      setAmountRupees('');
      onSettled();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0 }}>Settle up</h2>
      {error && <div className="error-banner">{error}</div>}

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ flex: '1 1 140px' }}>
          <label htmlFor="settle-from">Paid by</label>
          <select
            id="settle-from"
            value={fromMemberId}
            onChange={(e) => setFromMemberId(e.target.value)}
            style={{
              padding: '0.6rem 0.75rem',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '1rem',
            }}
          >
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group" style={{ flex: '1 1 140px' }}>
          <label htmlFor="settle-to">Paid to</label>
          <select
            id="settle-to"
            value={toMemberId}
            onChange={(e) => setToMemberId(e.target.value)}
            style={{
              padding: '0.6rem 0.75rem',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '1rem',
            }}
          >
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group" style={{ flex: '1 1 120px' }}>
          <label htmlFor="settle-amount">Amount (₹)</label>
          <input
            id="settle-amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />
        </div>
      </div>

      <button className="btn btn-primary" type="submit" disabled={submitting}>
        {submitting ? 'Recording...' : 'Record settlement'}
      </button>
    </form>
  );
}
