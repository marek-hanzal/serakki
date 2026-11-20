import { createParityIdentityFn } from "~parity/fn/createParityIdentityFn";
import { findParityDivergenceFn } from "~parity/fn/findParityDivergenceFn";
import { createParityCoverageFn, tallyParityOutcomeFn } from "~parity/fn/tallyParityOutcomeFn";
import type { ParityCoverage } from "~parity/fn/tallyParityOutcomeFn";
import type { ParityDivergence } from "~parity/fn/findParityDivergenceFn";
import type { ParityEngineFactory, ParityWorld } from "~parity/type/ParityEngine";
import type { ParityIntent } from "~parity/type/ParityIntent";

/** The reference engine's canonical observation after one step, read by scripts. */
interface ParityStepView {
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

export interface ParityLockstepResult {
	readonly steps: number;
	readonly observedStates: number;
	readonly observedViews: number;
	readonly coverage: ParityCoverage;
	readonly divergence?: {
		readonly step: number;
		readonly intent: ParityIntent | "create";
		readonly part: "outcome" | "session" | "state" | "view";
		readonly detail: ParityDivergence;
	};
}

/**
 * Runs one scenario on two engines in lockstep. Every step compares the canonical
 * gameplay outcome and session; states and views are compared at their cadence.
 * The first divergence ends the scenario because later steps compare different worlds.
 */
export const runParityLockstepFn = ({
	world,
	reference,
	candidate,
	script,
}: {
	readonly world: ParityWorld;
	readonly reference: ParityEngineFactory;
	readonly candidate: ParityEngineFactory;
	readonly script: ParityScript;
}): ParityLockstepResult => {
	const identities = [
		createParityIdentityFn(),
		createParityIdentityFn(),
	] as const;
	const created = [
		reference(world),
		candidate(world),
	] as const;
	const engines = created.flatMap((entry) =>
		entry.kind === "created"
			? [
					entry.engine,
				]
			: [],
	);
	const coverage = createParityCoverageFn();
	try {
		const creation = created.map((entry, index) =>
			identities[index].toCanonical(
				entry.kind === "created"
					? {
							kind: "created",
						}
					: entry,
			),
		);
		tallyParityOutcomeFn(coverage, "create", creation[0]);
		const createDivergence = findParityDivergenceFn(creation[0], creation[1]);
		if (createDivergence || engines.length !== 2)
			return {
				steps: 0,
				observedStates: 0,
				observedViews: 0,
				coverage,
				...(createDivergence
					? {
							divergence: {
								step: 0,
								intent: "create",
								part: "outcome",
								detail: createDivergence,
							},
						}
					: {}),
			};
		let latest: ParityStepView | null = null,
			observedStates = 0,
			observedViews = 0;
		for (let step = 1; ; step++) {
			const next = script(latest);
			if (next === null)
				return {
					steps: step - 1,
					observedStates,
					observedViews,
					coverage,
				};
			const { intent, state, view } = next;
			const observations = engines.map((engine, index) => {
				const identity = identities[index];
				const outcome = identity.toCanonical(engine.apply(identity.toRaw(intent)));
				const observed = engine.observe({
					state,
					view,
				});
				return {
					outcome,
					session: identity.toCanonical(observed.session),
					state: state ? identity.toCanonical(observed.state) : undefined,
					view: view ? identity.toCanonical(observed.view) : undefined,
				};
			});
			tallyParityOutcomeFn(coverage, intent, observations[0].outcome);
			for (const part of [
				"outcome",
				"session",
				"state",
				"view",
			] as const) {
				const detail = findParityDivergenceFn(observations[0][part], observations[1][part]);
				if (detail)
					return {
						steps: step,
						observedStates,
						observedViews,
						coverage,
						divergence: {
							step,
							intent,
							part,
							detail,
						},
					};
			}
			observedStates += Number(state);
			observedViews += Number(view);
			latest = {
				step,
				outcome: observations[0].outcome,
				session: observations[0].session,
				...(state
					? {
							state: observations[0].state,
						}
					: {}),
			};
		}
	} finally {
		for (const engine of engines) engine.free();
	}
};
