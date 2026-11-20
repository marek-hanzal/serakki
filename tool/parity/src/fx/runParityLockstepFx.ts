import { Effect } from "effect";
import { createParityIdentityFn } from "~parity/fn/createParityIdentityFn";
import { findParityDivergenceFn } from "~parity/fn/findParityDivergenceFn";
import type { ParityDivergence } from "~parity/fn/findParityDivergenceFn";
import type { ParityEngineFactory, ParityWorld } from "~parity/type/ParityEngine";
import type { ParityIntent } from "~parity/type/ParityIntent";
import type { ParityScript, ParityStepView } from "~parity/type/ParityScript";

/** Gameplay coverage of one scenario, from the reference engine's canonical observations. */
interface ParityCoverage {
	readonly outcomes: Record<string, number>;
	readonly facts: Record<string, number>;
	readonly refusals: Record<string, number>;
	readonly results: Record<string, number>;
	readonly views: Record<string, number>;
}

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

const readFn = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

// Intents that only drive the presentation protocol; without views their outcomes are views too.
const viewIntents: ReadonlySet<string> = new Set([
	"view.select",
	"publication.consume",
	"board.read",
]);

/**
 * Runs one scenario on two engines in lockstep. Every step compares the canonical
 * gameplay outcome and session; states and views are compared when the script asks.
 * Without `views`, views and the outcomes of view intents are not compared.
 * The first divergence ends the scenario because later steps compare different worlds.
 */
export const runParityLockstepFx = ({
	world,
	candidateWorld = world,
	referenceFn,
	candidateFn,
	scriptFn,
	views = true,
}: {
	readonly world: ParityWorld;
	readonly candidateWorld?: ParityWorld;
	readonly referenceFn: ParityEngineFactory;
	readonly candidateFn: ParityEngineFactory;
	readonly scriptFn: ParityScript;
	readonly views?: boolean;
}): Effect.Effect<ParityLockstepResult> =>
	Effect.scoped(
		Effect.gen(function* () {
			const coverage: ParityCoverage = {
				outcomes: {},
				facts: {},
				refusals: {},
				results: {},
				views: {},
			};
			const countFn = (counts: Record<string, number>, key: string) => {
				counts[key] = (counts[key] ?? 0) + 1;
			};
			const tallyOutcomeFn = (op: string, outcome: unknown) => {
				const kind = String(readFn(outcome, "kind"));
				countFn(coverage.outcomes, `${op}:${kind}`);
				if (kind === "created") return;
				if (kind === "accepted") {
					const facts = readFn(outcome, "facts");
					if (Array.isArray(facts))
						for (const fact of facts) countFn(coverage.facts, String(readFn(fact, "type")));
					const value = readFn(outcome, "value");
					const resultKind = readFn(value, "kind");
					const reason = readFn(value, "reason");
					if (typeof resultKind === "number" || typeof resultKind === "string")
						countFn(
							coverage.results,
							`${op}:${resultKind}${reason === undefined ? "" : `:${String(reason)}`}`,
						);
					else if (op === "item.activate") countFn(coverage.results, `${op}:${String(value)}`);
					return;
				}
				const error = readFn(outcome, "error");
				const errorReason =
					readFn(readFn(error, "fields"), "reason") ?? readFn(readFn(error, "detail"), "reason");
				countFn(
					coverage.refusals,
					`${String(readFn(error, "code"))}${errorReason === undefined ? "" : `:${String(errorReason)}`}`,
				);
			};
			const tallyViewFn = (view: unknown) => {
				countFn(coverage.views, readFn(view, "board") === null ? "board:absent" : "board:present");
				if (readFn(view, "detail") !== null) countFn(coverage.views, "detail:present");
				if (readFn(view, "interaction") !== null) countFn(coverage.views, "interaction:present");
				const hints = readFn(view, "hints");
				if (Array.isArray(hints))
					for (const hint of hints) countFn(coverage.views, `hint:${String(readFn(hint, "kind"))}`);
			};

			const identities = [
				createParityIdentityFn(),
				createParityIdentityFn(),
			] as const;
			const created = [
				yield* referenceFn(world),
				yield* candidateFn(candidateWorld),
			] as const;
			const creation = created.map((entry, index) =>
				identities[index].toCanonicalFn(
					entry.kind === "created"
						? {
								kind: "created",
							}
						: entry,
				),
			);
			tallyOutcomeFn("create", creation[0]);
			const createDivergence = findParityDivergenceFn(creation[0], creation[1]);
			if (createDivergence || created[0].kind !== "created" || created[1].kind !== "created")
				return {
					steps: 0,
					observedStates: 0,
					observedViews: 0,
					coverage,
					...(createDivergence
						? {
								divergence: {
									step: 0,
									intent: "create" as const,
									part: "outcome" as const,
									detail: createDivergence,
								},
							}
						: {}),
				};
			const engines = [
				created[0].engine,
				created[1].engine,
			] as const;
			let latest: ParityStepView | null = null,
				observedStates = 0,
				observedViews = 0;
			for (let step = 1; ; step++) {
				const next = scriptFn(latest);
				if (next === null)
					return {
						steps: step - 1,
						observedStates,
						observedViews,
						coverage,
					};
				const { intent, state } = next;
				const view = views && next.view;
				const observations = engines.map((engine, index) => {
					const identity = identities[index];
					const outcome = identity.toCanonicalFn(engine.applyFn(identity.toRawFn(intent)));
					const observed = engine.observeFn({
						state,
						view,
					});
					return {
						outcome,
						session: identity.toCanonicalFn(observed.session),
						state: state ? identity.toCanonicalFn(observed.state) : undefined,
						view: view ? identity.toCanonicalFn(observed.view) : undefined,
					};
				});
				tallyOutcomeFn(intent.op, observations[0].outcome);
				if (view) tallyViewFn(observations[0].view);
				for (const part of [
					"outcome",
					"session",
					"state",
					"view",
				] as const) {
					if (part === "outcome" && !views && viewIntents.has(intent.op)) continue;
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
		}),
	);
