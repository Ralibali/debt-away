import type { Loan } from "@/lib/payoff";

/** Entirely invented amounts for tests. No values are imported from member accounts. */
export const SNAPSHOT_DATE = new Date(Date.UTC(2031, 0, 1));
const base: Loan = {
  id: "sample-a", name: "Exempellån A", kind: "privatlan",
  has_collateral: false, is_revolving: false, original_amount: null,
  current_balance: 12000, credit_limit: null, nominal_rate: 12,
  min_payment: 1120, min_payment_pct: null, monthly_fee: 0,
  payment_day: null, interest_daily: false,
};
export const REFERENCE_LOANS: [Loan, Loan, Loan] = [
  base,
  { ...base, id: "sample-b", name: "Exempellån B", current_balance: 6000, nominal_rate: 6, min_payment: 630, monthly_fee: 5 },
  { ...base, id: "sample-c", name: "Exempelkredit C", kind: "kontokredit", is_revolving: true,
    current_balance: 2400, credit_limit: 7500, nominal_rate: 18, min_payment: 120, min_payment_pct: 6, monthly_fee: 12 },
];
