export function todayLocalDate(now = new Date()): string {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}

export function isReviewOverdue(reviewDueAt: string | null, today: string): boolean {
  return reviewDueAt!==null&&reviewDueAt<today;
}

export function matchesReviewDate(reviewDueAt: string | null, filter: 'all' | 'overdue' | 'scheduled' | 'unscheduled', today: string): boolean {
  if(filter==='overdue')return isReviewOverdue(reviewDueAt,today);
  if(filter==='scheduled')return reviewDueAt!==null&&!isReviewOverdue(reviewDueAt,today);
  if(filter==='unscheduled')return reviewDueAt===null;
  return true;
}
