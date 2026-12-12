import { useState } from 'react';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';

export function BalancesPanel({ balances, transfers = [], onQuickSettle }) {
  const [settlingIdx, setSettlingIdx] = useState(null);

  if (balances.length === 0) {
    return <p style={{ color: 'var(--muted)' }}>No balance records yet.</p>;
  }

  async function handleQuickSettle(transfer, idx) {
    if (!onQuickSettle) return;
    setSettlingIdx(idx);
    try {
      await onQuickSettle(transfer);
    } finally {
      setSettlingIdx(null);
    }
  }

  return (
    <div>
      <div style={{ display: 'grid', gap: '0.5rem' }}>
        {balances.map((b) => {
          const isPositive = b.netPaise > 0;
          const isNegative = b.netPaise < 0;
          const color = isPositive
            ? '#15803d'
            : isNegative
              ? 'var(--danger)'
              : 'var(--muted)';
          const label = isPositive ? 'gets back' : isNegative ? 'owes' : 'settled up';

          return (
            <div
              key={b.userId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.5rem 0',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span>{b.name}</span>
              <span style={{ color, fontWeight: 600 }}>
                {label}{' '}
                {b.netPaise !== 0 && <MoneyDisplay paise={Math.abs(b.netPaise)} />}
              </span>
            </div>
          );
        })}
      </div>

      {transfers.length > 0 && (
        <div style={{ marginTop: '1rem' }}>
          <h3 style={{ marginBottom: '0.5rem' }}>Suggested payments (simplified)</h3>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {transfers.map((t, idx) => (
              <div
                key={`${t.fromUserId}-${t.toUserId}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.5rem 0.75rem',
                  background: 'var(--bg)',
                  borderRadius: '6px',
                }}
              >
                <span>
                  <strong>{t.fromName}</strong> pays <strong>{t.toName}</strong>{' '}
                  <strong>
                    <MoneyDisplay paise={t.amountPaise} />
                  </strong>
                </span>
                {onQuickSettle && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={settlingIdx === idx}
                    onClick={() => handleQuickSettle(t, idx)}
                  >
                    {settlingIdx === idx ? 'Settling...' : 'Settle'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
