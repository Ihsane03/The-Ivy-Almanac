import { Component, computed, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PeopleStoreService } from '../../core/services/people-store.service';
import { Person, RelationshipType } from '../../core/models/people.models';
import { todayStr } from '../../core/services/date.util';

@Component({
  selector: 'app-people-page',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule],
  templateUrl: './people.page.html',
  styleUrl: './people.page.scss',
})
export class PeoplePage {
  q = signal('');
  relFilter = signal<'all' | RelationshipType>('all');
  showForm = signal(false);
  form: any = this.blank();
  today = todayStr();

  relationships: RelationshipType[] = ['friend','family','colleague','partner','acquaintance','other'];

  filtered = computed(() => {
    const q = this.q().toLowerCase().trim();
    const rel = this.relFilter();
    return this.people.people().filter(p => {
      if (rel !== 'all' && p.relationship !== rel) return false;
      if (!q) return true;
      return `${p.firstName} ${p.lastName}`.toLowerCase().includes(q);
    }).sort((a,b)=> (a.firstName+a.lastName).localeCompare(b.firstName+b.lastName));
  });

  constructor(public people: PeopleStoreService, private router: Router) {}

  blank(): Partial<Person> { return { firstName:'', lastName:'', relationship:'friend', birthday:'', notes:'', photo:'' }; }

  openNew() { this.form = this.blank(); this.showForm.set(true); }

  async onPhoto(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.form.photo = await this.readFile(file);
  }
  readFile(file: File): Promise<string> {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
  }

  save() {
    if (!this.form.firstName || !this.form.lastName) return;
    const p = this.people.savePerson({
      firstName: this.form.firstName, lastName: this.form.lastName,
      relationship: this.form.relationship, birthday: this.form.birthday || undefined,
      notes: this.form.notes || undefined, photo: this.form.photo || undefined,
    });
    this.showForm.set(false);
    this.router.navigate(['/people', p.id]);
  }

  open(p: Person) { this.router.navigate(['/people', p.id]); }
  lastTalked(p: Person) { return this.people.lastInteractionDate(p.id) || '—'; }

  quickInteraction(p: Person, ev: Event) {
    ev.stopPropagation();
    this.people.addInteraction({ personId: p.id, date: this.today, type: 'message', notes: 'Quick check-in' });
  }
}
