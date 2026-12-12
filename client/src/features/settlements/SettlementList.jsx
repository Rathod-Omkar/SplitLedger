import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';

export function SettlementList({ settlements }) {
  if (settlements.length === 0) {
    return <p style={{ color: 'var(--muted)' }}>No settlements recorded yet.</p>;
  }

  return (
    <div style={{ display: 'grid', gap: '0.5rem' }}>
      {settlements.map((s) => (
        <div
          key={s.id}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '0.5rem 0',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span>
            <strong>{s.from_member_name}</strong> paid <strong>{s.to_member_name}</strong>
          </span>
          <strong>
            <MoneyDisplay paise={s.amount_paise} />
          </strong>
        </div>
      ))}
    </div>
  );
}
