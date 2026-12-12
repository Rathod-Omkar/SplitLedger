import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';

export function ExpenseList({ expenses }) {
  if (expenses.length === 0) {
    return <p style={{ color: 'var(--muted)' }}>No expenses yet.</p>;
  }

  return (
    <div style={{ display: 'grid', gap: '0.75rem' }}>
      {expenses.map((exp) => (
        <div
          key={exp.id}
          style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <strong>{exp.description}</strong>
            <strong>
              <MoneyDisplay paise={exp.total_paise} />
            </strong>
          </div>
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
            Paid by {exp.paid_by_name}
          </div>
          <div style={{ fontSize: '0.85rem', marginTop: '0.5rem' }}>
            {exp.splits.map((s) => (
              <span key={s.user_id} style={{ marginRight: '0.75rem' }}>
                {s.user_name}: <MoneyDisplay paise={s.share_paise} />
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
