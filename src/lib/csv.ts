import type { Budget, Category, ExchangeRateBundle, Transaction, UserProfile } from '../types';
import { getTransactionDisplayAmount } from './money';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate spreadsheet formula injection (=, +, -, @)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(
  transactions: Transaction[],
  categories: Category[],
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const headers = [
    'Date',
    'Title',
    'Type',
    'Category',
    'Payment Method',
    'Original Amount',
    'Original Currency',
    `Display Amount (${displayCurrency})`,
    'Display Currency',
    'Exchange Rate',
    'Rate Source',
    'Notes',
  ];

  const rows = transactions.map((tx) => {
    const display = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    return [
      escapeCsvCell(tx.transaction_date),
      escapeCsvCell(tx.title),
      escapeCsvCell(tx.transaction_type),
      escapeCsvCell(catMap.get(tx.category_id) ?? 'Uncategorized'),
      escapeCsvCell(tx.payment_method),
      escapeCsvCell(tx.amount_original),
      escapeCsvCell(tx.currency_original),
      escapeCsvCell(display.amount),
      escapeCsvCell(display.currency),
      escapeCsvCell(display.rate),
      escapeCsvCell(display.source),
      escapeCsvCell(tx.notes),
    ].join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTransactionsCsv(
  transactions: Transaction[],
  categories: Category[],
  displayCurrency: string,
  scopeLabel: string,
  rateBundle?: ExchangeRateBundle | null,
): void {
  const csv = buildTransactionsCsv(transactions, categories, displayCurrency, rateBundle);
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    csv,
    `clearledger-transactions-${scopeLabel}-${dateStamp}.csv`,
    'text/csv;charset=utf-8;',
  );
}

export function exportJsonBackup(payload: {
  profile: UserProfile | null;
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
}): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const json = JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      app: 'ClearLedger Expense Tracker',
      schema_version: 1,
      ...payload,
    },
    null,
    2,
  );
  downloadTextFile(json, `clearledger-backup-${dateStamp}.json`, 'application/json');
}
