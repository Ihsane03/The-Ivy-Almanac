import { Component, computed, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PeopleStoreService } from '../../core/services/people-store.service';
import { GiftIdea, ActivityIdea, PersonInteraction } from '../../core/models/people.models';
import { todayStr } from '../../core/services/date.util';

@Component({
  selector: 'app-person-detail',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, RouterLink],
  templateUrl: './person-detail.page.html',
  styleUrl: './person-detail.page.scss',
})
export class PersonDetailPage {
  id = '';
  today = todayStr();
  tab: 'info'|'interactions'|'gifts'|'activities' = 'info';
  editMode = false;
  editForm: any = {};
  interactionForm: Partial<PersonInteraction> = { date: this.today, type: 'message', notes: '' };
  giftForm: Partial<GiftIdea> = { title: '', status: 'idea' };
  activityForm: Partial<ActivityIdea> = { title: '', status: 'idea' };

  person = computed(() => this.people.getPerson(this.id));
  interactions = computed(() => this.people.interactionsFor(this.id));
  gifts = computed(() => this.people.giftsFor(this.id));
  activities = computed(() => this.people.activitiesFor(this.id));
  lastTalked = computed(() => this.people.lastInteractionDate(this.id));

  constructor(private route: ActivatedRoute, private router: Router, public people: PeopleStoreService) {
    this.id = this.route.snapshot.paramMap.get('id') || '';
    this.route.paramMap.subscribe(p => this.id = p.get('id') || '');
  }

  startEdit() {
    const p = this.person(); if (!p) return;
    this.editForm = { ...p };
    this.editMode = true;
  }
  async onPhoto(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => this.editForm.photo = String(r.result);
    r.readAsDataURL(file);
  }
  saveEdit() {
    const p = this.person(); if (!p) return;
    this.people.savePerson({ ...p, ...this.editForm });
    this.editMode = false;
  }
  deletePerson() {
    if (!confirm('Delete this person and their interaction/idea history? Calendar entries will be kept but unlinked.')) return;
    this.people.deletePerson(this.id);
    this.router.navigate(['/people']);
  }

  addInteraction() {
    if (!this.interactionForm.date) return;
    this.people.addInteraction({ personId: this.id, date: this.interactionForm.date!, type: this.interactionForm.type as any, notes: this.interactionForm.notes });
    this.interactionForm = { date: this.today, type: 'message', notes: '' };
  }
  quickToday() { this.people.addInteraction({ personId: this.id, date: this.today, type: 'message', notes: 'Quick check-in' }); }

  saveGift() {
    if (!this.giftForm.title) return;
    this.people.saveGift({ personId: this.id, title: this.giftForm.title!, description: this.giftForm.description, url: this.giftForm.url, estimatedPrice: this.giftForm.estimatedPrice as any, notes: this.giftForm.notes, status: (this.giftForm.status as any) || 'idea' });
    this.giftForm = { title: '', status: 'idea' };
  }
  deleteGift(id: string) { this.people.deleteGift(id); }

  saveActivity() {
    if (!this.activityForm.title) return;
    this.people.saveActivity({ personId: this.id, title: this.activityForm.title!, description: this.activityForm.description, estimatedCost: this.activityForm.estimatedCost as any, location: this.activityForm.location, notes: this.activityForm.notes, status: (this.activityForm.status as any) || 'idea' });
    this.activityForm = { title: '', status: 'idea' };
  }
  deleteActivity(id: string) { this.people.deleteActivity(id); }
  toCalendar(id: string) { this.people.activityToCalendar(id); alert('Added to calendar (today). You can move/edit it from Calendar.'); }
}
