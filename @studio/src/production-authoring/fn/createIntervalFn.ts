import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** A new Interval pulses every five seconds with an empty direct Outcome plan. */
export const createIntervalFn = (uid: number): ProductionDraft.Interval => ({
	uid,
	intervalMs: 5000,
	type: "sequence",
	outcome: [],
});
