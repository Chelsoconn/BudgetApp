// Returns the "budget month" — switches to the next month at 6pm CST
// on the last day of the current month.
export function getBudgetNow() {
  const now = new Date();

  // Convert to CST (UTC-6)
  const cst = new Date(now.toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const cstHour = cst.getHours();
  const cstDay = cst.getDate();
  const cstMonth = cst.getMonth();
  const cstYear = cst.getFullYear();

  // Last day of current month
  const lastDay = new Date(cstYear, cstMonth + 1, 0).getDate();

  // If it's the last day and 6pm or later, roll to next month
  if (cstDay === lastDay && cstHour >= 18) {
    const next = new Date(cstYear, cstMonth + 1, 1);
    return { month: next.getMonth(), year: next.getFullYear() };
  }

  return { month: cstMonth, year: cstYear };
}
