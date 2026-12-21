import type { CategoryInput } from '../types';

/**
 * Editable starter categories per Appendix A of the specification.
 * Users can add, rename, recolor, change icons, and archive categories in Settings.
 */
export const STARTER_CATEGORIES: CategoryInput[] = [
  // Expense categories
  { name: 'Food & Dining', transaction_type: 'expense', icon_key: 'utensils', color_hex: '#F97316' },
  { name: 'Transport', transaction_type: 'expense', icon_key: 'car', color_hex: '#38BDF8' },
  { name: 'Shopping', transaction_type: 'expense', icon_key: 'shopping-bag', color_hex: '#A78BFA' },
  { name: 'Bills & Utilities', transaction_type: 'expense', icon_key: 'zap', color_hex: '#FACC15' },
  { name: 'Entertainment', transaction_type: 'expense', icon_key: 'film', color_hex: '#EC4899' },
  { name: 'Health', transaction_type: 'expense', icon_key: 'heart-pulse', color_hex: '#F43F5E' },
  { name: 'Education', transaction_type: 'expense', icon_key: 'graduation-cap', color_hex: '#6366F1' },
  { name: 'Travel', transaction_type: 'expense', icon_key: 'plane', color_hex: '#14B8A6' },
  { name: 'Personal Care', transaction_type: 'expense', icon_key: 'sparkles', color_hex: '#E879F9' },
  { name: 'Other Expense', transaction_type: 'expense', icon_key: 'receipt', color_hex: '#94A3B8' },
  // Income categories
  { name: 'Salary / Allowance', transaction_type: 'income', icon_key: 'briefcase', color_hex: '#34D399' },
  { name: 'Freelance / Business', transaction_type: 'income', icon_key: 'laptop', color_hex: '#22D3EE' },
  { name: 'Investment / Interest', transaction_type: 'income', icon_key: 'trending-up', color_hex: '#60A5FA' },
  { name: 'Gift / Refund', transaction_type: 'income', icon_key: 'gift', color_hex: '#A3E635' },
  { name: 'Other Income', transaction_type: 'income', icon_key: 'wallet', color_hex: '#818CF8' },
];

export const CATEGORY_COLOR_PALETTE = [
  '#F97316',
  '#FB923C',
  '#FACC15',
  '#A3E635',
  '#34D399',
  '#14B8A6',
  '#22D3EE',
  '#38BDF8',
  '#60A5FA',
  '#5B8CFF',
  '#6366F1',
  '#8B7CFA',
  '#A78BFA',
  '#E879F9',
  '#EC4899',
  '#F43F5E',
  '#F87171',
  '#94A3B8',
];
