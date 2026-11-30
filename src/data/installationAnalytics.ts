import { isCalendarDate } from '../domain/utils';
import type { DateRange } from '../domain/types';
import { request } from './api';

export type Cut = 'day' | 'fortnight' | 'month' | 'quarter' | 'year' | 'range';
export function installationCut(cut: Exclude<Cut,'range'>, day: string): DateRange {
  if (!isCalendarDate(day)) return { from: '', to: '' };
  if (cut === 'day') return { from: day, to: day };
  const year = day.slice(0, 4);
  if (cut === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` };
  const month = Number(day.slice(5, 7));
  const first = cut === 'quarter' ? Math.floor((month - 1) / 3) * 3 + 1 : month;
  const last = cut === 'quarter' ? first + 2 : month;
  const monthOf = (n: number) => `${year}-${String(n).padStart(2, '0')}`;
  const monthEnd = new Date(`${monthOf(last)}-01T12:00:00Z`);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const earlyFortnight = cut === 'fortnight' && Number(day.slice(8)) <= 15;
  return { from: `${monthOf(first)}-${cut === 'fortnight' && !earlyFortnight ? '16' : '01'}`,
    to: earlyFortnight ? `${monthOf(last)}-15` : monthEnd.toISOString().slice(0,10) };
}

export interface InstallationPeriodStats {
  closedInstallations: number; closedVisits: number; onTime: number; late: number;
  averageLateMinutes: number | null; workedInstallations: number; netWorkMinutes: number;
}
export interface InstallationPeriodReport extends DateRange {
  totals: InstallationPeriodStats;
  installers?: (InstallationPeriodStats & { id: string; name: string })[];
}
export function apiInstallationAnalytics({from, to}: DateRange) {
  return request<InstallationPeriodReport>(`/installations/analytics?${new URLSearchParams({from,to})}`);
}
