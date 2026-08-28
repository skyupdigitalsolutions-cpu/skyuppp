export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const toPaise = (rupees) => Math.round(Number(rupees) * 100);
export const fromPaise = (paise) => round2(Number(paise) / 100);
export const inr = (n) =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
