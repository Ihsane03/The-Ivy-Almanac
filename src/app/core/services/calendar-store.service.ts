import { Injectable, computed, signal } from '@angular/core';
import { CalendarEntry, CalendarEntryTypeId, CalendarSettings, PlanningPeriod } from '../models/calendar.models';
import { StorageService } from './storage.service';
import { addDays, clampDay, compareDate, formatDateRange, nowIso, parseDateStr, toDateStr, todayStr, uid } from './date.util';

const SETTINGS_KEY = 'wb.calendar.settings.v1';
const ENTRIES_KEY = 'wb.calendar.entries.v1';
const OFFSET_KEY = 'wb.calendar.periodOffset.v1';

const DEFAULT_COLORS: Record<CalendarEntryTypeId, string> = {
  event: '#572344',
  activity: '#929577',
  task: '#77722F',
  reminder: '#BDD4EB',
  appointment: '#7A3A62',
};

@Injectable({ providedIn: 'root' })
export class CalendarStoreService {
  readonly settings = signal<CalendarSettings>({
    id: 'default', periodStartDay: 1, periodEndDay: 31, defaultView: 'period', defaultColors: { ...DEFAULT_COLORS }, updatedAt: nowIso(),
  });
  readonly entries = signal<CalendarEntry[]>([]);
  readonly periodOffset = signal<number>(0);

  readonly today = todayStr();

  readonly currentPeriod = computed<PlanningPeriod>(() => this.computePeriod(this.periodOffset(), this.settings()));

  readonly periodEntries = computed(() => {
    const p = this.currentPeriod();
    return this.expandEntries(this.entries()).filter(e => e.startDate <= p.end && (e.endDate ?? e.startDate) >= p.start)
      .sort((a, b) => (a.startDate + (a.startTime ?? '')).localeCompare(b.startDate + (b.startTime ?? '')));
  });

  constructor(private storage: StorageService) {
    this.settings.set(this.storage.get<CalendarSettings>(SETTINGS_KEY, this.settings()));
    this.entries.set(this.storage.get<CalendarEntry[]>(ENTRIES_KEY, []));
    this.periodOffset.set(this.storage.get(OFFSET_KEY, 0));
  }

  private persist(): void {
    this.storage.set(SETTINGS_KEY, this.settings());
    this.storage.set(ENTRIES_KEY, this.entries());
    this.storage.set(OFFSET_KEY, this.periodOffset());
  }

  updateSettings(patch: Partial<CalendarSettings>): void {
    this.settings.update(s => ({ ...s, ...patch, updatedAt: nowIso() }));
    this.persist();
  }

  nextPeriod(): void { this.periodOffset.update(o => o + 1); this.persist(); }
  prevPeriod(): void { this.periodOffset.update(o => o - 1); this.persist(); }
  resetPeriod(): void { this.periodOffset.set(0); this.persist(); }

  computePeriod(offset: number, settings: CalendarSettings): PlanningPeriod {
    const base = this.basePeriodForDate(this.today, settings);
    let start = parseDateStr(base.start);
    if (offset >= 0) {
      for (let i = 0; i < offset; i++) {
        const nextStart = addDays(this.periodEndForStart(toDateStr(start), settings), 1);
        start = parseDateStr(nextStart);
      }
    } else {
      for (let i = 0; i < -offset; i++) {
        const prevEnd = addDays(toDateStr(start), -1);
        const prevBase = this.basePeriodForDate(prevEnd, settings);
        start = parseDateStr(prevBase.start);
      }
    }
    const startStr = toDateStr(start);
    const endStr = this.periodEndForStart(startStr, settings);
    return { start: startStr, end: endStr, label: formatDateRange(startStr, endStr) };
  }

  private basePeriodForDate(dateStr: string, settings: CalendarSettings): { start: string; end: string } {
    const d = parseDateStr(dateStr);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const dom = d.getDate();
    const sDay = Math.max(1, Math.min(31, settings.periodStartDay || 1));

    let startYear = y, startMonth = m;
    const startDayThisMonth = clampDay(y, m, sDay);
    if (dom < startDayThisMonth) {
      const prev = new Date(y, m - 2, 1);
      startYear = prev.getFullYear();
      startMonth = prev.getMonth() + 1;
    }
    const startStr = `${startYear}-${String(startMonth).padStart(2, '0')}-${String(clampDay(startYear, startMonth, sDay)).padStart(2, '0')}`;
    const endStr = this.periodEndForStart(startStr, settings);
    if (dateStr > endStr) {
      const next = new Date(startYear, startMonth, 1);
      const ny = next.getFullYear(), nm = next.getMonth() + 1;
      const s2 = `${ny}-${String(nm).padStart(2, '0')}-${String(clampDay(ny, nm, sDay)).padStart(2, '0')}`;
      return { start: s2, end: this.periodEndForStart(s2, settings) };
    }
    return { start: startStr, end: endStr };
  }

  private periodEndForStart(startStr: string, settings: CalendarSettings): string {
    const s = parseDateStr(startStr);
    const sDay = Math.max(1, Math.min(31, settings.periodStartDay || 1));
    const eDay = Math.max(1, Math.min(31, settings.periodEndDay || 31));
    let endYear = s.getFullYear();
    let endMonth = s.getMonth() + 1;
    if (eDay <= sDay) {
      const n = new Date(endYear, endMonth, 1);
      endYear = n.getFullYear();
      endMonth = n.getMonth() + 1;
    }
    const endDay = clampDay(endYear, endMonth, eDay);
    return `${endYear}-${String(endMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  }

  saveEntry(partial: Partial<CalendarEntry> & { title: string; startDate: string; type: CalendarEntryTypeId }): CalendarEntry {
    const now = nowIso();
    if (partial.id) {
      let updated: CalendarEntry | undefined;
      this.entries.update(list => list.map(e => {
        if (e.id !== partial.id) return e;
        updated = { ...e, ...partial, updatedAt: now } as CalendarEntry;
        return updated;
      }));
      this.persist();
      return updated!;
    }
    const entry: CalendarEntry = {
      id: uid('cal'),
      title: partial.title,
      description: partial.description,
      startDate: partial.startDate,
      endDate: partial.endDate,
      startTime: partial.startTime,
      endTime: partial.endTime,
      allDay: partial.allDay ?? false,
      type: partial.type,
      color: partial.color || this.settings().defaultColors[partial.type],
      personId: partial.personId,
      outfitId: partial.outfitId,
      notes: partial.notes,
      recurrence: partial.recurrence ?? 'none',
      recurrenceUntil: partial.recurrenceUntil,
      source: partial.source,
      createdAt: now,
      updatedAt: now,
    };
    this.entries.update(list => [...list, entry]);
    this.persist();
    return entry;
  }

  deleteEntry(id: string): void {
    this.entries.update(list => list.filter(e => e.id !== id));
    this.persist();
  }

  moveEntry(id: string, newStart: string): void {
    this.entries.update(list => list.map(e => {
      if (e.id !== id) return e;
      const diff = this.dayDiff(e.startDate, newStart);
      return {
        ...e,
        startDate: newStart,
        endDate: e.endDate ? addDays(e.endDate, diff) : undefined,
        updatedAt: nowIso(),
      };
    }));
    this.persist();
  }

  private dayDiff(a: string, b: string): number {
    const da = parseDateStr(a).getTime();
    const db = parseDateStr(b).getTime();
    return Math.round((db - da) / 86400000);
  }

  expandEntries(entries: CalendarEntry[]): CalendarEntry[] {
    const out: CalendarEntry[] = [];
    for (const e of entries) {
      out.push(e);
      if (!e.recurrence || e.recurrence === 'none') continue;
      const limit = e.recurrenceUntil ?? addDays(e.startDate, 366);
      let cur = e.startDate;
      let guard = 0;
      while (guard++ < 500) {
        cur = this.nextRecurrence(cur, e.recurrence);
        if (compareDate(cur, limit) > 0) break;
        const span = e.endDate ? this.dayDiff(e.startDate, e.endDate) : 0;
        out.push({ ...e, id: `${e.id}__${cur}`, startDate: cur, endDate: span ? addDays(cur, span) : undefined });
      }
    }
    return out;
  }

  private nextRecurrence(date: string, rec: NonNullable<CalendarEntry['recurrence']>): string {
    const d = parseDateStr(date);
    if (rec === 'daily') d.setDate(d.getDate() + 1);
    else if (rec === 'weekly') d.setDate(d.getDate() + 7);
    else if (rec === 'monthly') d.setMonth(d.getMonth() + 1);
    else if (rec === 'yearly') d.setFullYear(d.getFullYear() + 1);
    return toDateStr(d);
  }

  upsertBirthdayEntry(personId: string, personName: string, birthday: string): void {
    const source = { kind: 'birthday' as const, refId: personId };
    const thisYear = new Date().getFullYear();
    const mmdd = birthday.slice(5);
    const anchor = `${thisYear}-${mmdd}`;
    const existing = this.entries().find(e => e.source?.kind === 'birthday' && e.source.refId === personId);
    if (existing) {
      this.saveEntry({ ...existing, title: `🎂 ${personName}`, startDate: anchor, recurrence: 'yearly', type: 'event', allDay: true, source });
    } else {
      this.saveEntry({ title: `🎂 ${personName}`, startDate: anchor, type: 'event', allDay: true, recurrence: 'yearly', source });
    }
  }

  removeBirthdayEntry(personId: string): void {
    this.entries.update(list => list.filter(e => !(e.source?.kind === 'birthday' && e.source.refId === personId)));
    this.persist();
  }

  daysForPeriod(p: PlanningPeriod): string[] {
    const days: string[] = [];
    let cur = p.start;
    while (cur <= p.end) { days.push(cur); cur = addDays(cur, 1); }
    return days;
  }
}
