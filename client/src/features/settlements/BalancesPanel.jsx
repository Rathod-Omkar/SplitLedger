import { useState } from 'react';
import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';

export function BalancesPanel({ balances, expenses = [], pairwiseDebts = [], onBack }) {
  const [tab, setTab] = useState('balances');

  // Compute each member's total share across non-voided expenses
  const shareTotals = new Map();
  let groupTotalPaise = 0;
  for (const exp of expenses) {
    if (exp.voided_at) continue;
    groupTotalPaise += Number(exp.total_paise);
    for (const s of exp.splits || []) {
      const key = String(s.member_id);
      shareTotals.set(key, (shareTotals.get(key) || 0) + Number(s.share_paise));
    }
  }

  return (
    <div>
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'balances' ? 'active' : ''}`}
          onClick={() => setTab('balances')}
        >
          Lending / Borrowing
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'expenses' ? 'active' : ''}`}
          onClick={() => setTab('expenses')}
        >
          Expense Shares
        </button>
      </div>

      {tab === 'balances' ? (
        <div>
          {balances.map((b) => {
            const isPositive = b.netPaise > 0;
            const isNegative = b.netPaise < 0;
            const color = isPositive
              ? 'var(--success)'
              : isNegative
                ? 'var(--danger)'
                : 'var(--muted)';

            return (
              <div key={b.memberId} className="row-item">
                <span>{b.displayName}</span>
                <span style={{ color, fontWeight: 600 }}>
                  <MoneyDisplay paise={b.netPaise} />
                </span>
              </div>
            );
          })}

          <p style={{ fontSize: '0.85rem', color: 'var(--muted)', textAlign: 'center', marginTop: '0.75rem' }}>
            <span style={{ color: 'var(--success)', fontWeight: 600 }}>Green</span> is to receive /{' '}
            <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Red</span> is to pay
          </p>

          <details style={{ marginTop: '1rem' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--muted)' }}>
              How is this calculated?
            </summary>
            <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
              {pairwiseDebts.length === 0 ? (
                <p style={{ color: 'var(--muted)', margin: 0 }}>
                  No expense-based debts between pairs.
                </p>
              ) : (
                pairwiseDebts.map((pair) => (
                  <div
                    key={`${pair.fromMemberId}-${pair.toMemberId}`}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      padding: '0.65rem 0.75rem',
                    }}
                  >
                    <div>
                      <strong>{pair.fromName}</strong> owes <strong>{pair.toName}</strong>{' '}
                      <strong>
                        <MoneyDisplay paise={pair.amountPaise} />
                      </strong>
                    </div>
                    <ul
                      style={{
                        margin: '0.4rem 0 0',
                        paddingLeft: '1.25rem',
                        fontSize: '0.88rem',
                        color: 'var(--muted)',
                      }}
                    >
                      {pair.expenses.map((exp) => (
                        <li key={`${exp.expenseId}-${exp.fromMemberId}`}>
                          {exp.description}: {exp.fromName} owed {exp.toName}{' '}
                          <MoneyDisplay paise={exp.amountPaise} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </details>
        </div>
      ) : (
        <div>
          {balances.map((b) => (
            <div key={b.memberId} className="row-item">
              <span>{b.displayName}</span>
              <strong>
                <MoneyDisplay paise={shareTotals.get(String(b.memberId)) || 0} />
              </strong>
            </div>
          ))}
          <div className="row-item" style={{ borderTop: '2px solid var(--border)', marginTop: '0.25rem' }}>
            <strong>Total Group Expense</strong>
            <strong>
              <MoneyDisplay paise={groupTotalPaise} />
            </strong>
          </div>
        </div>
      )}

      {onBack && (
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%', marginTop: '1rem' }}
          onClick={onBack}
        >
          Back
        </button>
      )}
    </div>
  );
}
