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
    return <p className="hint-text">Add another member to record a settlement.</p>;
  }

  const num = Number(amountRupees);
  const amountPaise = Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;

  let disabledReason = '';
  if (!amountPaise) {
    disabledReason = 'Enter an amount';
  } else if (fromMemberId === toMemberId) {
    disabledReason = 'Payer and receiver must be different';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (disabledReason) {
      setError(disabledReason);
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
          >
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group" style={{ flex: '1 1 140px' }}>
          <label htmlFor="settle-amount">Amount</label>
          <div className="amount-input-wrap">
            <span className="amount-prefix" aria-hidden="true">
              ₹
            </span>
            <input
              id="settle-amount"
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
      </div>

      <button
        className="btn btn-primary"
        type="submit"
        disabled={submitting || Boolean(disabledReason)}
      >
        {submitting ? 'Recording...' : 'Record settlement'}
      </button>
      {!submitting && disabledReason && (
        <p className="hint-text" style={{ textAlign: 'center', marginTop: '0.5rem' }}>
          {disabledReason}
        </p>
      )}
    </form>
  );
}
