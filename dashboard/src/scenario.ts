import { money } from "./insights";

export function scenario(payouts: number[], limit: number) {
  const reviews = payouts.filter((value) => value > limit);
  const oversight = reviews.reduce((sum, value) => sum + value, 0);
  const eligible = payouts.reduce((sum, value) => sum + value, 0) - oversight;
  const rate =
    payouts.length === 0 ? null : (100 * reviews.length) / payouts.length;
  return { limit, reviews: reviews.length, oversight, eligible, rate };
}

export type Scenario = ReturnType<typeof scenario>;

export function summary(current: Scenario, proposed: Scenario) {
  const delta = proposed.reviews - current.reviews;
  if (current.rate === null) return "No approved payouts to compare.";
  if (delta === 0)
    return "The number of reviews and the value eligible for automatic payment would stay the same.";
  const count = Math.abs(delta);
  const difference = money(Math.abs(proposed.eligible - current.eligible));
  return [
    String(count),
    delta > 0 ? "more" : "fewer",
    count === 1 ? "review" : "reviews",
    "would be required.",
    difference,
    delta > 0 ? "less" : "more",
    "would qualify for automatic payment.",
  ].join(" ");
}
