import { jsPDF } from 'jspdf';
import { formatDate } from './formatDate';
import type { StatementLine } from '@/lib/strata';

// EasyCollect palette (see DESIGN.md). Helvetica stands in for Archivo.
const BRAND: [number, number, number] = [14, 59, 48];
const INK: [number, number, number] = [18, 36, 29];
const QUIET: [number, number, number] = [85, 99, 91];
const RULE: [number, number, number] = [218, 216, 207];
const LATE: [number, number, number] = [166, 58, 23];

const money = (n: number) => `${n < 0 ? '-' : ''}J$${Math.abs(Math.round(n)).toLocaleString('en-JM')}`;

export interface StatementPdfData {
  complex: string;
  address?: string;
  lot: string;
  owner: string;
  from: string;
  to: string;
  opening: number;
  lines: StatementLine[];
  closing: number;
  /** Who issued it: the strata corporation or its manager. */
  issuer?: string;
  bank?: { name?: string; accountName?: string; accountNumber?: string; branch?: string };
}

/** Builds the statement. Kept apart from saving so it can be tested. */
export function buildStatementPdf(data: StatementPdfData): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 48;
  const right = width - margin;
  let y = margin;

  const color = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2]);
  const rule = (at: number, weight = 0.5) => {
    doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    doc.setLineWidth(weight);
    doc.line(margin, at, right, at);
  };

  const columns = () => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    color(QUIET);
    doc.text('Date', margin, y);
    doc.text('Details', margin + 86, y);
    doc.text('Amount', right - 100, y, { align: 'right' });
    doc.text('Balance', right, y, { align: 'right' });
    y += 8;
    rule(y);
    y += 16;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  color(BRAND);
  doc.text('Statement of account', margin, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  color(QUIET);
  doc.text(`${formatDate(data.from)} to ${formatDate(data.to)}`, right, y + 14, { align: 'right' });
  y += 40;
  rule(y, 1);
  y += 22;

  const fact = (label: string, value: string, x: number) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); color(QUIET);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); color(INK);
    doc.text(doc.splitTextToSize(value || 'Not set', 230)[0], x, y + 15);
  };
  fact('Complex', data.complex, margin);
  fact('Lot', data.lot, margin + 260);
  y += 38;
  fact('Owner', data.owner, margin);
  fact('Issued by', data.issuer ?? '', margin + 260);
  y += 44;

  columns();

  doc.setFontSize(10);
  const row = (date: string, text: string, amount: string, balance: string, bold = false) => {
    if (y > height - 110) { doc.addPage(); y = margin; columns(); doc.setFontSize(10); }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    color(INK);
    doc.text(date, margin, y);
    doc.text(doc.splitTextToSize(text, 250)[0], margin + 86, y);
    doc.text(amount, right - 100, y, { align: 'right' });
    doc.text(balance, right, y, { align: 'right' });
    y += 8;
    rule(y);
    y += 16;
  };

  row(formatDate(data.from), 'Balance brought forward', '', money(data.opening));
  if (data.lines.length === 0) row('', 'Nothing billed or paid in this period', '', '');
  for (const line of data.lines) row(formatDate(line.date), line.text, money(line.amount), money(line.balance));

  y += 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(QUIET);
  doc.text(data.closing > 0 ? 'Balance owing' : data.closing < 0 ? 'Balance in credit' : 'Balance', right - 130, y + 6, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  color(data.closing > 0 ? LATE : BRAND);
  doc.text(money(Math.abs(data.closing)), right, y + 8, { align: 'right' });
  y += 44;

  const bank = data.bank;
  if (bank && (bank.name || bank.accountNumber)) {
    if (y > height - 120) { doc.addPage(); y = margin; }
    rule(y);
    y += 20;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); color(INK);
    doc.text('Where to pay', margin, y);
    y += 16;
    doc.setFont('helvetica', 'normal'); color(QUIET);
    const parts = [bank.name, bank.branch, bank.accountName, bank.accountNumber].filter(Boolean) as string[];
    doc.text(parts.join('   '), margin, y);
    y += 14;
  }

  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); color(QUIET);
  doc.text(`Prepared with EasyCollect on ${formatDate(new Date().toISOString())}`, margin, height - 40);
  return doc;
}

export function downloadStatementPdf(data: StatementPdfData): void {
  const safe = (s: string) => s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'lot';
  buildStatementPdf(data).save(`Statement ${safe(data.lot)} ${safe(data.complex)}.pdf`);
}
