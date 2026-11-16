import { Component, computed, signal } from '@angular/core';
import { NgFor, NgIf, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CalendarStoreService } from '../../core/services/calendar-store.service';
import { PeopleStoreService } from '../../core/services/people-store.service';
import { WardrobeStoreService } from '../../core/services/wardrobe-store.service';
import { CalendarEntry, CalendarEntryTypeId } from '../../core/models/calendar.models';
import { todayStr, toDateStr, parseDateStr } from '../../core/services/date.util';

@Component({
  selector: 'app-calendar-page',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, FormsModule, RouterLink],
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.scss',
})
export class CalendarPage {
  today = todayStr();
  selectedDate = signal(this.today);
  filterType = signal<'all' | CalendarEntryTypeId>('all');
  showForm = signal(false);
  showSettings = signal(false);
  editing: CalendarEntry | null = null;

  form: any = this.blankForm();
  settingsForm: any = {};

  types: { id: CalendarEntryTypeId; label: string }[] = [
    { id: 'event', label: 'Event' },
    { id: 'activity', label: 'Activity' },
    { id: 'task', label: 'Task' },
    { id: 'reminder', label: 'Reminder' },
    { id: 'appointment', label: 'Appointment' },
  ];

  days = computed(() => this.cal.daysForPeriod(this.cal.currentPeriod()));
  entriesByDate = computed(() => {
    const map = new Map<string, CalendarEntry[]>();
    const filter = this.filterType();
    for (const e of this.cal.periodEntries()) {
      if (filter !== 'all' && e.type !== filter) continue;
      // place on each day it spans within period
      const start = e.startDate < this.cal.currentPeriod().start ? this.cal.currentPeriod().start : e.startDate;
      const end = (e.endDate ?? e.startDate) > this.cal.currentPeriod().end ? this.cal.currentPeriod().end : (e.endDate ?? e.startDate);
      let cur = start;
      while (cur <= end) {
        if (!map.has(cur)) map.set(cur, []);
        map.get(cur)!.push(e);
        const d = parseDateStr(cur); d.setDate(d.getDate() + 1); cur = toDateStr(d);
      }
    }
    return map;
  });

  selectedEntries = computed(() => this.entriesByDate().get(this.selectedDate()) ?? []);

  constructor(public cal: CalendarStoreService, public people: PeopleStoreService, public wardrobe: WardrobeStoreService) {
    // ensure selected date is inside period
    const p = this.cal.currentPeriod();
    if (this.today >= p.start && this.today <= p.end) this.selectedDate.set(this.today);
    else this.selectedDate.set(p.start);
  }

  blankForm(date?: string) {
    return {
      title: '', description: '', startDate: date ?? this.selectedDate(), endDate: '', startTime: '', endTime: '',
      allDay: false, type: 'event' as CalendarEntryTypeId, color: '',
      personId: '', outfitId: '', notes: '', recurrence: 'none', recurrenceUntil: ''
    };
  }

  openNew(date?: string) {
    if (date) this.selectedDate.set(date);
    this.editing = null;
    this.form = this.blankForm(date);
    this.showForm.set(true);
  }

  openEdit(e: CalendarEntry) {
    this.editing = e;
    this.form = { ...e, endDate: e.endDate ?? '', startTime: e.startTime ?? '', endTime: e.endTime ?? '', color: e.color ?? '', personId: e.personId ?? '', outfitId: e.outfitId ?? '', notes: e.notes ?? '', description: e.description ?? '', recurrence: e.recurrence ?? 'none', recurrenceUntil: e.recurrenceUntil ?? '' };
    this.showForm.set(true);
  }

  saveForm() {
    if (!this.form.title || !this.form.startDate) return;
    this.cal.saveEntry({
      id: this.editing?.id,
      title: this.form.title,
      description: this.form.description || undefined,
      startDate: this.form.startDate,
      endDate: this.form.endDate || undefined,
      startTime: this.form.allDay ? undefined : (this.form.startTime || undefined),
      endTime: this.form.allDay ? undefined : (this.form.endTime || undefined),
      allDay: !!this.form.allDay,
      type: this.form.type,
      color: this.form.color || undefined,
      personId: this.form.personId || undefined,
      outfitId: this.form.outfitId || undefined,
      notes: this.form.notes || undefined,
      recurrence: this.form.recurrence || 'none',
      recurrenceUntil: this.form.recurrenceUntil || undefined,
    });
    this.showForm.set(false);
  }

  deleteEntry(e: CalendarEntry) {
    const baseId = e.id.includes('__') ? e.id.split('__')[0] : e.id;
    if (confirm('Delete this entry? Recurring series will be removed.')) {
      this.cal.deleteEntry(baseId);
      this.showForm.set(false);
    }
  }

  moveEntry(e: CalendarEntry, dir: number) {
    const baseId = e.id.includes('__') ? e.id.split('__')[0] : e.id;
    const d = parseDateStr(e.startDate); d.setDate(d.getDate() + dir);
    this.cal.moveEntry(baseId, toDateStr(d));
  }

  openSettings() {
    const s = this.cal.settings();
    this.settingsForm = { ...s, defaultColors: { ...s.defaultColors } };
    this.showSettings.set(true);
  }
  saveSettings() {
    this.cal.updateSettings({
      periodStartDay: Number(this.settingsForm.periodStartDay),
      periodEndDay: Number(this.settingsForm.periodEndDay),
      defaultView: this.settingsForm.defaultView,
      defaultColors: this.settingsForm.defaultColors,
    });
    this.showSettings.set(false);
  }

  monthLabel(dateStr: string): string {
    const d = parseDateStr(dateStr);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  weekday(dateStr: string): string { return parseDateStr(dateStr).toLocaleDateString(undefined, { weekday: 'short' }); }
  isToday(d: string) { return d === this.today; }
  isPast(d: string) { return d < this.today; }

  personName(id?: string): string {
    if (!id) return '';
    const p = this.people.getPerson(id);
    return p ? `${p.firstName} ${p.lastName}` : '';
  }
  outfitName(id?: string): string {
    if (!id) return '';
    return this.wardrobe.getOutfit(id)?.name ?? '';
  }
}
