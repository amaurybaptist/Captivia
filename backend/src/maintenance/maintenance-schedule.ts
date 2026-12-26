const DAY_MS = 24 * 60 * 60_000;

/** Dernière échéance de maintenance (03:41 UTC), et suivante, sans dérive de fuseau. */
export function dailyMaintenanceWindow(now: Date): {
  due: Date;
  next: Date;
} {
  const due = new Date(now);
  due.setUTCHours(3, 41, 0, 0);
  if (due > now) due.setTime(due.getTime() - DAY_MS);
  return { due, next: new Date(due.getTime() + DAY_MS) };
}
