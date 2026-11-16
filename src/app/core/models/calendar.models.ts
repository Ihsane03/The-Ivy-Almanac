export type CalendarEntryTypeId = 'event' | 'activity' | 'task' | 'reminder' | 'appointment';

export interface CalendarSettings {
  id: string;
  periodStartDay: number; // 1-31, day-of-month anchor
  periodEndDay: number;   // 1-31, day-of-month anchor
  defaultView: 'period' | 'week' | 'list';
  defaultColors: Record<CalendarEntryTypeId, string>;
  updatedAt: string;
}

export interface CalendarEntry {
  id: string;
  title: string;
  description?: string;
  startDate: string; // ISO date YYYY-MM-DD
  endDate?: string;
  startTime?: string; // HH:mm
  endTime?: string;
  allDay: boolean;
  type: CalendarEntryTypeId;
  color?: string;
  personId?: string;
  outfitId?: string;
  notes?: string;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  recurrenceUntil?: string;
  source?: { kind: 'birthday' | 'activity-idea'; refId: string };
  createdAt: string;
  updatedAt: string;
}

export interface PlanningPeriod {
  start: string; // YYYY-MM-DD
  end: string;   // YYYY-MM-DD
  label: string;
}
