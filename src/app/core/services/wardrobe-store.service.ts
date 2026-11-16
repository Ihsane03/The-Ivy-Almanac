import { Injectable, signal } from '@angular/core';
import { ClothingItem, Outfit, OutfitLabel } from '../models/wardrobe.models';
import { StorageService } from './storage.service';
import { nowIso, uid } from './date.util';

const ITEMS_KEY = 'wb.wardrobe.items.v1';
const OUTFITS_KEY = 'wb.wardrobe.outfits.v1';
const LABELS_KEY = 'wb.wardrobe.labels.v1';

@Injectable({ providedIn: 'root' })
export class WardrobeStoreService {
  readonly items = signal<ClothingItem[]>([]);
  readonly outfits = signal<Outfit[]>([]);
  readonly labels = signal<OutfitLabel[]>([]);

  constructor(private storage: StorageService) {
    this.items.set(this.storage.get(ITEMS_KEY, []));
    this.outfits.set(this.storage.get(OUTFITS_KEY, []));
    this.labels.set(this.storage.get(LABELS_KEY, this.defaultLabels()));
  }

  private defaultLabels(): OutfitLabel[] {
    const mk = (name: string, category: OutfitLabel['category']) => ({ id: uid('lbl'), name, category, createdAt: nowIso() });
    return [
      mk('Hot','weather'), mk('Cold','weather'), mk('Rainy','weather'), mk('Mild','weather'),
      mk('Casual','style'), mk('Business','style'), mk('Elegant','style'), mk('Sporty','style'),
      mk('Work','occasion'), mk('University','occasion'), mk('Going out','occasion'),
      mk('Spring','season'), mk('Summer','season'), mk('Autumn','season'), mk('Winter','season'),
    ];
  }

  private persist() {
    this.storage.set(ITEMS_KEY, this.items());
    this.storage.set(OUTFITS_KEY, this.outfits());
    this.storage.set(LABELS_KEY, this.labels());
  }

  getItem(id: string) { return this.items().find(i => i.id === id); }
  getOutfit(id: string) { return this.outfits().find(o => o.id === id); }
  getLabel(id: string) { return this.labels().find(l => l.id === id); }

  saveItem(i: Partial<ClothingItem> & { name: string; type: ClothingItem['type']; mainColor: string; season: ClothingItem['season'] }): ClothingItem {
    const now = nowIso();
    if (i.id) {
      let updated!: ClothingItem;
      this.items.update(list => list.map(x => x.id === i.id ? (updated = { ...x, ...i, updatedAt: now } as ClothingItem) : x));
      this.persist(); return updated;
    }
    const rec: ClothingItem = { id: uid('item'), name: i.name, photo: i.photo, type: i.type, mainColor: i.mainColor, secondaryColors: i.secondaryColors, season: i.season, warmthLevel: i.warmthLevel, notes: i.notes, createdAt: now, updatedAt: now };
    this.items.update(list => [...list, rec]); this.persist(); return rec;
  }
  deleteItem(id: string) {
    this.items.update(list => list.filter(i => i.id !== id));
    this.outfits.update(list => list.map(o => ({ ...o, clothingItemIds: o.clothingItemIds.filter(x => x !== id) })));
    this.persist();
  }

  saveOutfit(o: Partial<Outfit> & { name: string }): Outfit {
    const now = nowIso();
    if (o.id) {
      let updated!: Outfit;
      this.outfits.update(list => list.map(x => x.id === o.id ? (updated = { ...x, ...o, updatedAt: now } as Outfit) : x));
      this.persist(); return updated;
    }
    const rec: Outfit = { id: uid('outfit'), name: o.name, photo: o.photo, rating: o.rating ?? 0, clothingItemIds: o.clothingItemIds ?? [], labelIds: o.labelIds ?? [], weatherSuitability: o.weatherSuitability, theme: o.theme, notes: o.notes, createdAt: now, updatedAt: now };
    this.outfits.update(list => [...list, rec]); this.persist(); return rec;
  }
  deleteOutfit(id: string) { this.outfits.update(list => list.filter(o => o.id !== id)); this.persist(); }

  saveLabel(l: Partial<OutfitLabel> & { name: string; category: OutfitLabel['category'] }): OutfitLabel {
    if (l.id) {
      let updated!: OutfitLabel;
      this.labels.update(list => list.map(x => x.id === l.id ? (updated = { ...x, ...l }) : x));
      this.persist(); return updated;
    }
    const rec: OutfitLabel = { id: uid('lbl'), name: l.name, category: l.category, createdAt: nowIso() };
    this.labels.update(list => [...list, rec]); this.persist(); return rec;
  }
  deleteLabel(id: string) {
    this.labels.update(list => list.filter(l => l.id !== id));
    this.outfits.update(list => list.map(o => ({ ...o, labelIds: o.labelIds.filter(x => x !== id) })));
    this.persist();
  }
}
