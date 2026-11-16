export type ClothingType = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'accessory' | 'other';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter' | 'all';

export interface ClothingItem {
  id: string;
  name: string;
  photo?: string;
  type: ClothingType;
  mainColor: string;
  secondaryColors?: string[];
  season: Season;
  warmthLevel?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OutfitLabel {
  id: string;
  name: string;
  category: 'weather' | 'style' | 'occasion' | 'season' | 'custom';
  createdAt: string;
}

export interface Outfit {
  id: string;
  name: string;
  photo?: string;
  rating: number; // 1-5
  clothingItemIds: string[];
  labelIds: string[];
  weatherSuitability?: string;
  theme?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
