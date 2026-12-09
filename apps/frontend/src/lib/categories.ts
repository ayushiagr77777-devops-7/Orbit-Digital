import {
  Gamepad2,
  Headphones,
  House,
  Laptop,
  Plug,
  Smartphone,
  Tv,
  Watch,
  type LucideIcon,
} from 'lucide-react';

export type CategoryEnum =
  | 'SMARTPHONES'
  | 'LAPTOPS'
  | 'TVS'
  | 'AUDIO'
  | 'GAMING'
  | 'WEARABLES'
  | 'SMART_HOME'
  | 'ACCESSORIES';

export interface CategoryInfo {
  id: CategoryEnum;
  slug: string;
  label: string;
  icon: LucideIcon;
}

export const CATEGORIES: CategoryInfo[] = [
  { id: 'SMARTPHONES', slug: 'smartphones', label: 'Smartphones', icon: Smartphone },
  { id: 'LAPTOPS', slug: 'laptops', label: 'Laptops', icon: Laptop },
  { id: 'TVS', slug: 'tvs', label: 'TVs', icon: Tv },
  { id: 'AUDIO', slug: 'audio', label: 'Audio', icon: Headphones },
  { id: 'GAMING', slug: 'gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'WEARABLES', slug: 'wearables', label: 'Wearables', icon: Watch },
  { id: 'SMART_HOME', slug: 'smart-home', label: 'Smart Home', icon: House },
  { id: 'ACCESSORIES', slug: 'accessories', label: 'Accessories', icon: Plug },
];

export const categoryBySlug = (slug?: string) => CATEGORIES.find((c) => c.slug === slug);
export const categoryById = (id: string) => CATEGORIES.find((c) => c.id === id);
