// All money is whole paise (1 rupee = 100 paise). Never floats, never rupees in state.
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 5499900 -> "₹54,999". Uses Indian digit grouping: 12345678 paise -> "₹1,23,456.78". */
export function formatPaise(paise: number | string): string {
  const n = typeof paise === 'string' ? Number(paise) : paise;
  const rupees = n / 100;
  return '₹' + (Number.isInteger(rupees) ? inr.format(rupees) : inr2.format(rupees));
}

/** A simple display figure for the "EMI from" line. Not a financial quote. */
export function emiPerMonth(paise: number, months = 12): number {
  return Math.ceil(paise / 100 / months) * 100;
}

export const savingsPaise = (mrp: number, price: number) => Math.max(0, mrp - price);
