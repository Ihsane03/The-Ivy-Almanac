export type RelationshipType = 'friend' | 'family' | 'colleague' | 'partner' | 'acquaintance' | 'other';
export type InteractionType = 'call' | 'message' | 'in-person' | 'video' | 'other';
export type GiftStatus = 'idea' | 'planned' | 'purchased';
export type ActivityIdeaStatus = 'idea' | 'planned' | 'done';

export interface PersonInteraction {
  id: string;
  personId: string;
  date: string; // YYYY-MM-DD
  type?: InteractionType;
  notes?: string;
  createdAt: string;
}

export interface GiftIdea {
  id: string;
  personId: string;
  title: string;
  description?: string;
  url?: string;
  estimatedPrice?: number;
  notes?: string;
  status: GiftStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityIdea {
  id: string;
  personId: string;
  title: string;
  description?: string;
  estimatedCost?: number;
  location?: string;
  notes?: string;
  status: ActivityIdeaStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  photo?: string; // data URL for frontend-only
  birthday?: string; // YYYY-MM-DD (year may be placeholder)
  relationship: RelationshipType;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
