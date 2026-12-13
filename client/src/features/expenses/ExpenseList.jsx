import { MoneyDisplay } from '../../components/MoneyDisplay.jsx';

function formatShortDate(iso) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function ExpenseList({ expenses, isAdmin, currentMemberId, onEdit, onDelete }) {
  if (expenses.length === 0) {
    return (
      <p style={{ color: 'var(--muted)', margin: 0 }}>
        Tap &ldquo;Add an expense&rdquo; to record payments between members.
      </p>
    );
  }

  return (
    <div>
      {expenses.map((exp) => {
        const canModify =
          isAdmin || String(exp.created_by_member_id) === String(currentMemberId);

        return (
          <div key={exp.id} className="row-item">
            <div>
              <strong>{exp.description}</strong>
              <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: '0.15rem' }}>
                {exp.paid_by_name} paid ({formatShortDate(exp.created_at)})
              </div>
              <div className="avatar-dots">
                {exp.splits
                  .filter((s) => Number(s.share_paise) > 0)
                  .map((s) => (
                    <span
                      key={s.member_id}
                      className="avatar-dot"
                      title={`${s.member_name}: ₹${(Number(s.share_paise) / 100).toFixed(2)}`}
                    >
                      {s.member_name.charAt(0).toUpperCase()}
                    </span>
                  ))}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
              <strong style={{ whiteSpace: 'nowrap' }}>
                <MoneyDisplay paise={exp.total_paise} />
              </strong>
              {canModify && (
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onEdit?.(exp)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ color: 'var(--danger)', borderColor: '#fecaca' }}
                    onClick={() => onDelete?.(exp)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
