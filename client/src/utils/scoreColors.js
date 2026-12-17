export function getScoreColor(score) {
  if (score >= 80) {
    return {
      stroke: '#10b981',
      text: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-500',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (score >= 60) {
    return {
      stroke: '#f59e0b',
      text: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-500',
      badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    stroke: '#ef4444',
    text: 'text-rose-600 dark:text-rose-400',
    bg: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  };
}
