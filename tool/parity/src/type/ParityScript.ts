import type { ParityIntent } from "~parity/type/ParityIntent";

/** The reference engine's canonical observation after one step, read by scripts. */
export interface ParityStepView {
	readonly step: number;
	readonly outcome: unknown;
	readonly session: unknown;
	readonly state?: unknown;
}

/**
 * Decides the next intent and which costly parts both engines observe after it,
 * from the reference observation of the previous step; `null` ends the scenario.
 */
export type ParityScript = (latest: ParityStepView | null) => {
	readonly intent: ParityIntent;
	readonly state: boolean;
	readonly view: boolean;
} | null;
