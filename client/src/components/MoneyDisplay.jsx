export function formatPaise(paise) {
  const num = Number(paise);
  const abs = Math.abs(num);
  const formatted = (abs / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function MoneyDisplay({ paise }) {
  return <span>{formatPaise(paise)}</span>;
}
