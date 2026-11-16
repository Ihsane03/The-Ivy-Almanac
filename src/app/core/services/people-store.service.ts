import { Injectable, signal } from '@angular/core';
import { ActivityIdea, GiftIdea, Person, PersonInteraction } from '../models/people.models';
import { StorageService } from './storage.service';
import { nowIso, uid } from './date.util';
import { CalendarStoreService } from './calendar-store.service';

const PEOPLE_KEY = 'wb.people.v1';
const INTERACTIONS_KEY = 'wb.interactions.v1';
const GIFTS_KEY = 'wb.gifts.v1';
const ACTIVITIES_KEY = 'wb.activities.v1';

@Injectable({ providedIn: 'root' })
export class PeopleStoreService {
  readonly people = signal<Person[]>([]);
  readonly interactions = signal<PersonInteraction[]>([]);
  readonly gifts = signal<GiftIdea[]>([]);
  readonly activities = signal<ActivityIdea[]>([]);

  constructor(private storage: StorageService, private calendar: CalendarStoreService) {
    this.people.set(this.storage.get(PEOPLE_KEY, []));
    this.interactions.set(this.storage.get(INTERACTIONS_KEY, []));
    this.gifts.set(this.storage.get(GIFTS_KEY, []));
    this.activities.set(this.storage.get(ACTIVITIES_KEY, []));
  }

  private persist(): void {
    this.storage.set(PEOPLE_KEY, this.people());
    this.storage.set(INTERACTIONS_KEY, this.interactions());
    this.storage.set(GIFTS_KEY, this.gifts());
    this.storage.set(ACTIVITIES_KEY, this.activities());
  }

  getPerson(id: string) { return this.people().find(p => p.id === id); }
  interactionsFor(personId: string) { return this.interactions().filter(i => i.personId === personId).sort((a,b)=>b.date.localeCompare(a.date)); }
  giftsFor(personId: string) { return this.gifts().filter(g => g.personId === personId); }
  activitiesFor(personId: string) { return this.activities().filter(a => a.personId === personId); }

  lastInteractionDate(personId: string): string | undefined {
    return this.interactionsFor(personId)[0]?.date;
  }

  savePerson(p: Partial<Person> & { firstName: string; lastName: string; relationship: Person['relationship'] }): Person {
    const now = nowIso();
    if (p.id) {
      let updated!: Person;
      this.people.update(list => list.map(x => x.id === p.id ? (updated = { ...x, ...p, updatedAt: now }) : x));
      if (updated.birthday) this.calendar.upsertBirthdayEntry(updated.id, `${updated.firstName} ${updated.lastName}`.trim(), updated.birthday);
      else this.calendar.removeBirthdayEntry(updated.id);
      this.persist();
      return updated;
    }
    const person: Person = {
      id: uid('person'),
      firstName: p.firstName, lastName: p.lastName,
      photo: p.photo, birthday: p.birthday,
      relationship: p.relationship, notes: p.notes,
      createdAt: now, updatedAt: now,
    };
    this.people.update(list => [...list, person]);
    if (person.birthday) this.calendar.upsertBirthdayEntry(person.id, `${person.firstName} ${person.lastName}`.trim(), person.birthday);
    this.persist();
    return person;
  }

  deletePerson(id: string): void {
    this.people.update(list => list.filter(p => p.id !== id));
    this.interactions.update(list => list.filter(i => i.personId !== id));
    this.gifts.update(list => list.filter(g => g.personId !== id));
    this.activities.update(list => list.filter(a => a.personId !== id));
    this.calendar.removeBirthdayEntry(id);
    this.persist();
  }

  addInteraction(i: Omit<PersonInteraction, 'id' | 'createdAt'>): PersonInteraction {
    const rec: PersonInteraction = { ...i, id: uid('int'), createdAt: nowIso() };
    this.interactions.update(list => [...list, rec]);
    this.persist();
    return rec;
  }

  saveGift(g: Partial<GiftIdea> & { personId: string; title: string }): GiftIdea {
    const now = nowIso();
    if (g.id) {
      let updated!: GiftIdea;
      this.gifts.update(list => list.map(x => x.id === g.id ? (updated = { ...x, ...g, updatedAt: now } as GiftIdea) : x));
      this.persist(); return updated;
    }
    const rec: GiftIdea = { id: uid('gift'), personId: g.personId, title: g.title, description: g.description, url: g.url, estimatedPrice: g.estimatedPrice, notes: g.notes, status: g.status ?? 'idea', createdAt: now, updatedAt: now };
    this.gifts.update(list => [...list, rec]); this.persist(); return rec;
  }
  deleteGift(id: string) { this.gifts.update(l => l.filter(x => x.id !== id)); this.persist(); }

  saveActivity(a: Partial<ActivityIdea> & { personId: string; title: string }): ActivityIdea {
    const now = nowIso();
    if (a.id) {
      let updated!: ActivityIdea;
      this.activities.update(list => list.map(x => x.id === a.id ? (updated = { ...x, ...a, updatedAt: now } as ActivityIdea) : x));
      this.persist(); return updated;
    }
    const rec: ActivityIdea = { id: uid('act'), personId: a.personId, title: a.title, description: a.description, estimatedCost: a.estimatedCost, location: a.location, notes: a.notes, status: a.status ?? 'idea', createdAt: now, updatedAt: now };
    this.activities.update(list => [...list, rec]); this.persist(); return rec;
  }
  deleteActivity(id: string) { this.activities.update(l => l.filter(x => x.id !== id)); this.persist(); }

  activityToCalendar(activityId: string): void {
    const a = this.activities().find(x => x.id === activityId);
    if (!a) return;
    const person = this.getPerson(a.personId);
    this.calendar.saveEntry({
      title: a.title,
      description: a.description,
      startDate: new Date().toISOString().slice(0,10),
      type: 'activity',
      personId: a.personId,
      notes: [a.notes, person ? `With ${person.firstName} ${person.lastName}` : ''].filter(Boolean).join('\n'),
      source: { kind: 'activity-idea', refId: a.id },
      allDay: true,
    });
  }
}
