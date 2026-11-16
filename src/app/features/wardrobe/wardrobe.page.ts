import { Component, computed, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WardrobeStoreService } from '../../core/services/wardrobe-store.service';
import { ClothingItem, Outfit, OutfitLabel } from '../../core/models/wardrobe.models';

@Component({
  selector: 'app-wardrobe-page',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule],
  templateUrl: './wardrobe.page.html',
  styleUrl: './wardrobe.page.scss',
})
export class WardrobePage {
  tab: 'outfits' | 'items' | 'labels' = 'outfits';
  q = signal('');
  labelFilter = signal('all');
  typeFilter = signal('all');
  seasonFilter = signal('all');

  showOutfitForm = signal(false);
  showItemForm = signal(false);
  editingOutfit: Outfit | null = null;
  editingItem: ClothingItem | null = null;
  outfitForm: any = {};
  itemForm: any = {};
  newLabelName = '';
  newLabelCat: OutfitLabel['category'] = 'custom';

  filteredOutfits = computed(() => {
    const q = this.q().toLowerCase();
    const lf = this.labelFilter();
    return this.wardrobe.outfits().filter(o => {
      if (q && !o.name.toLowerCase().includes(q)) return false;
      if (lf !== 'all' && !o.labelIds.includes(lf)) return false;
      return true;
    }).sort((a,b)=> b.rating - a.rating || a.name.localeCompare(b.name));
  });

  filteredItems = computed(() => {
    const tf = this.typeFilter(); const sf = this.seasonFilter();
    return this.wardrobe.items().filter(i => (tf==='all'||i.type===tf) && (sf==='all'||i.season===sf));
  });

  constructor(public wardrobe: WardrobeStoreService) {}

  // labels
  labelName(id: string) { return this.wardrobe.getLabel(id)?.name ?? id; }
  addLabel() { if(!this.newLabelName.trim()) return; this.wardrobe.saveLabel({ name: this.newLabelName.trim(), category: this.newLabelCat }); this.newLabelName=''; }
  removeLabel(id: string) { if(confirm('Delete this label? It will be removed from outfits.')) this.wardrobe.deleteLabel(id); }

  // outfits
  openNewOutfit() { this.editingOutfit = null; this.outfitForm = { name:'', rating:0, clothingItemIds:[], labelIds:[], weatherSuitability:'', theme:'', notes:'', photo:'' }; this.showOutfitForm.set(true); }
  openEditOutfit(o: Outfit) { this.editingOutfit = o; this.outfitForm = { ...o, clothingItemIds:[...o.clothingItemIds], labelIds:[...o.labelIds] }; this.showOutfitForm.set(true); }
  async onOutfitPhoto(ev: Event) { const f=(ev.target as HTMLInputElement).files?.[0]; if(f) this.outfitForm.photo = await this.read(f); }
  toggleOutfitLabel(id: string) { const a: string[] = this.outfitForm.labelIds||[]; const i=a.indexOf(id); if(i>=0) a.splice(i,1); else a.push(id); this.outfitForm.labelIds=a; }
  toggleOutfitItem(id: string) { const a: string[] = this.outfitForm.clothingItemIds||[]; const i=a.indexOf(id); if(i>=0) a.splice(i,1); else a.push(id); this.outfitForm.clothingItemIds=a; }
  saveOutfit() { if(!this.outfitForm.name) return; this.wardrobe.saveOutfit({ ...this.outfitForm, id: this.editingOutfit?.id, rating: Number(this.outfitForm.rating||0) }); this.showOutfitForm.set(false); }
  deleteOutfit(o: Outfit) { if(confirm('Delete this outfit?')) { this.wardrobe.deleteOutfit(o.id); this.showOutfitForm.set(false); } }
  setRating(o: Outfit, r: number) { this.wardrobe.saveOutfit({ ...o, rating: r }); }

  // items
  openNewItem() { this.editingItem = null; this.itemForm = { name:'', type:'top', mainColor:'#929577', season:'all', secondaryColorsText:'', notes:'', photo:'' }; this.showItemForm.set(true); }
  openEditItem(i: ClothingItem) { this.editingItem = i; this.itemForm = { ...i, secondaryColorsText: (i.secondaryColors||[]).join(', ') }; this.showItemForm.set(true); }
  async onItemPhoto(ev: Event) { const f=(ev.target as HTMLInputElement).files?.[0]; if(f) this.itemForm.photo = await this.read(f); }
  saveItem() {
    if(!this.itemForm.name) return;
    const secondaryColors = (this.itemForm.secondaryColorsText||'').split(',').map((s:string)=>s.trim()).filter(Boolean);
    this.wardrobe.saveItem({ ...this.itemForm, id: this.editingItem?.id, secondaryColors });
    this.showItemForm.set(false);
  }
  deleteItem(i: ClothingItem) { if(confirm('Delete this clothing item? It will be removed from outfits.')) { this.wardrobe.deleteItem(i.id); this.showItemForm.set(false); } }

  read(file: File): Promise<string> { return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(String(r.result)); r.onerror=rej; r.readAsDataURL(file); }); }
  itemName(id: string) { return this.wardrobe.getItem(id)?.name ?? '(uncatalogued item)'; }
}
