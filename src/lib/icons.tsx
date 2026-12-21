import {
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  Music,
  Plane,
  Receipt,
  Repeat,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface IconOption {
  key: string;
  label: string;
  Icon: LucideIcon;
}

export const ICON_OPTIONS: IconOption[] = [
  { key: 'utensils', label: 'Food', Icon: Utensils },
  { key: 'coffee', label: 'Coffee', Icon: Coffee },
  { key: 'car', label: 'Transport', Icon: Car },
  { key: 'shopping-bag', label: 'Shopping', Icon: ShoppingBag },
  { key: 'shopping-cart', label: 'Groceries', Icon: ShoppingCart },
  { key: 'zap', label: 'Utilities', Icon: Zap },
  { key: 'home', label: 'Home', Icon: Home },
  { key: 'film', label: 'Entertainment', Icon: Film },
  { key: 'music', label: 'Music', Icon: Music },
  { key: 'heart-pulse', label: 'Health', Icon: HeartPulse },
  { key: 'graduation-cap', label: 'Education', Icon: GraduationCap },
  { key: 'plane', label: 'Travel', Icon: Plane },
  { key: 'sparkles', label: 'Personal Care', Icon: Sparkles },
  { key: 'smartphone', label: 'Tech', Icon: Smartphone },
  { key: 'credit-card', label: 'Bills', Icon: CreditCard },
  { key: 'shield', label: 'Insurance', Icon: Shield },
  { key: 'repeat', label: 'Subscription', Icon: Repeat },
  { key: 'receipt', label: 'Receipt', Icon: Receipt },
  { key: 'briefcase', label: 'Salary', Icon: Briefcase },
  { key: 'laptop', label: 'Freelance', Icon: Laptop },
  { key: 'trending-up', label: 'Investment', Icon: TrendingUp },
  { key: 'gift', label: 'Gift', Icon: Gift },
  { key: 'wallet', label: 'Wallet', Icon: Wallet },
  { key: 'tag', label: 'Tag', Icon: Tag },
];

export const ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  ICON_OPTIONS.map((o) => [o.key, o.Icon]),
);

export function getCategoryIcon(iconKey: string): LucideIcon {
  return ICON_MAP[iconKey] ?? Tag;
}
