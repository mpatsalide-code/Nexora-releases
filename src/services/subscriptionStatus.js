const ACTIVE_ISH_STATUSES = ['active', 'trialing', 'past_due'];

// Premium access is period-aware. A canceled subscription remains usable only
// through its paid-through date; incomplete/unpaid/paused rows are not active.
export function isSubscriptionRowActive(row, now = new Date()) {
  if (!row) return false;
  const periodEnd = row.current_period_end ? new Date(row.current_period_end) : null;
  const periodEndOk = !periodEnd || periodEnd > now;
  return (
    (ACTIVE_ISH_STATUSES.includes(row.status) && periodEndOk) ||
    (row.status === 'canceled' && Boolean(periodEnd) && periodEndOk)
  );
}
