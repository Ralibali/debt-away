import { describe, expect, it } from "vitest";
import { REFERENCE_LOANS, SNAPSHOT_DATE } from "@/lib/seed-portfolio";
import {
  currentMonthlyInterest,
  effectiveRate,
  minimumPayment,
  monthlyFee,
  monthlyInterest,
  simulate,
} from "@/lib/payoff";

const [first, second, revolving] = REFERENCE_LOANS;
const totalBalance = REFERENCE_LOANS.reduce((sum, loan) => sum + loan.current_balance, 0);
const fees = REFERENCE_LOANS.reduce((sum, loan) => sum + monthlyFee(loan), 0);
const minimums = REFERENCE_LOANS.reduce(
  (sum, loan) => sum + minimumPayment(loan, loan.current_balance),
  0,
);

// All amounts below belong to the invented fixture in seed-portfolio.ts.
describe("syntetisk portfölj", () => {
  it("summerar kapitalet", () => {
    expect(totalBalance).toBe(20400);
  });

  it("viktar räntan efter lånets saldo", () => {
    const weightedRate = REFERENCE_LOANS.reduce(
      (sum, loan) => sum + loan.current_balance * effectiveRate(loan),
      0,
    ) / totalBalance;
    expect(weightedRate).toBeCloseTo(10.941176, 5);
  });

  it("summerar månadsräntan", () => {
    expect(currentMonthlyInterest(REFERENCE_LOANS)).toBe(186);
  });

  it("summerar de fasta avgifterna", () => {
    expect(fees).toBe(17);
  });

  it("räknar månadens och årets kostnad utan amortering", () => {
    const monthlyCost = currentMonthlyInterest(REFERENCE_LOANS) + fees;
    expect(monthlyCost).toBe(203);
    expect(monthlyCost * 12).toBe(2436);
  });

  it("skiljer minimibetalningar från avgifter", () => {
    expect(minimums).toBe(1900);
    expect(minimums + fees).toBe(1917);
  });

  it("räknar första månadens amortering", () => {
    expect(minimums - currentMonthlyInterest(REFERENCE_LOANS)).toBe(1714);
    expect(simulate(REFERENCE_LOANS, 0, "baseline", SNAPSHOT_DATE).schedule[0]!.principalPaid)
      .toBe(1714);
  });
});

describe("enskilda exempellån", () => {
  it("betalar ett fast annuitetslån med beräknad slutbetalning", () => {
    const result = simulate([first], 0, "baseline", SNAPSHOT_DATE);
    expect(result.months).toBe(12);
    expect(result.totalInterest).toBeCloseTo(757.50, 2);
    expect(result.schedule.at(-1)!.totalBalance).toBe(0);
  });

  it("fördelar den första betalningen mellan ränta och kapital", () => {
    const row = simulate([first], 0, "baseline", SNAPSHOT_DATE).schedule[0]!.payments[first.id]!;
    expect(row.interest).toBe(120);
    expect(row.principal).toBe(1000);
    expect(row.balance).toBe(11000);
  });

  it("förkortar tiden och sänker räntan med extra amortering", () => {
    const result = simulate([first], 600, "avalanche", SNAPSHOT_DATE);
    expect(result.months).toBe(8);
    expect(result.totalInterest).toBeCloseTo(502.93, 2);
  });

  it("slutbetalar en löpande kredit med dess minimibelopp", () => {
    const result = simulate([revolving], 0, "baseline", SNAPSHOT_DATE);
    expect(result.months).toBe(19);
    expect(result.totalInterest).toBeCloseTo(365.17, 2);
    expect(minimumPayment(revolving, 5000)).toBe(300);
    expect(minimumPayment(revolving, 1000)).toBe(150);
    expect(minimumPayment(revolving, 20)).toBeCloseTo(20.3);
  });

  it("avräknar räntan från kreditens första minimibetalning", () => {
    const row = simulate([revolving], 0, "baseline", SNAPSHOT_DATE).schedule[0]!.payments[revolving.id]!;
    expect(row.interest).toBe(36);
    expect(row.principal).toBe(114);
    expect(row.fee).toBe(12);
    expect(row.total).toBe(162);
  });

  it("visar hur en fast avgift höjer årskostnaden", () => {
    const yearlyCostRate = (
      monthlyInterest(revolving, revolving.current_balance) + monthlyFee(revolving)
    ) * 12 / revolving.current_balance * 100;
    expect(effectiveRate(revolving)).toBe(18);
    expect(yearlyCostRate).toBe(24);
  });

  it("skiljer kostnaden från den del som minskar skulden", () => {
    const cost = monthlyInterest(revolving, revolving.current_balance) + monthlyFee(revolving);
    const payment = minimumPayment(revolving, revolving.current_balance) + monthlyFee(revolving);
    expect(cost).toBe(48);
    expect(payment - cost).toBe(114);
  });
});

describe("syntetisk kapitalinsats", () => {
  const paidOff = [revolving];
  const remaining = [first, second];
  const capital = paidOff.reduce((sum, loan) => sum + loan.current_balance, 0);
  const cost = currentMonthlyInterest(paidOff) + paidOff.reduce((sum, loan) => sum + monthlyFee(loan), 0);
  const freed = paidOff.reduce(
    (sum, loan) => sum + minimumPayment(loan, loan.current_balance) + monthlyFee(loan),
    0,
  );

  it("summerar kapitalet för den valda insatsen", () => {
    expect(capital).toBe(2400);
  });

  it("summerar kostnaden som försvinner", () => {
    expect(currentMonthlyInterest(paidOff)).toBe(36);
    expect(cost).toBe(48);
  });

  it("beräknar årskostnaden i förhållande till insatsen", () => {
    expect(cost * 12 / capital).toBeCloseTo(0.24);
  });

  it("frigör hela minimibetalningen inklusive avgift", () => {
    expect(freed).toBe(162);
  });

  it("behåller de återstående lånen och deras kapital", () => {
    expect(remaining).toHaveLength(2);
    expect(remaining.reduce((sum, loan) => sum + loan.current_balance, 0)).toBe(18000);
    expect(REFERENCE_LOANS).toHaveLength(3);
  });

  it("låter frigjort utrymme minska återbetalningstid och ränta", () => {
    const base = simulate(remaining, 0, "avalanche", SNAPSHOT_DATE);
    const rollover = simulate(remaining, freed, "avalanche", SNAPSHOT_DATE);
    if (base.months === null || rollover.months === null) throw new Error("Ofullständig återbetalning");
    expect(rollover.months).toBeLessThan(base.months);
    expect(rollover.totalInterest).toBeLessThan(base.totalInterest);
  });

  it("jämför insats och hela portföljen med samma månadsbudget", () => {
    const remainingMinimums = remaining.reduce(
      (sum, loan) => sum + minimumPayment(loan, loan.current_balance) + monthlyFee(loan),
      0,
    );
    expect(remainingMinimums + freed).toBe(minimums + fees);
    const withCapital = simulate(remaining, freed, "avalanche", SNAPSHOT_DATE);
    const withoutCapital = simulate(REFERENCE_LOANS, 0, "avalanche", SNAPSHOT_DATE);
    if (withCapital.months === null || withoutCapital.months === null) throw new Error("Ofullständig återbetalning");
    expect(withCapital.months).toBeLessThan(withoutCapital.months);
    expect(withCapital.totalInterest).toBeLessThan(withoutCapital.totalInterest);
  });
});
