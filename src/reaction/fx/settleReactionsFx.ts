import { Effect, Option } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import { ReactionEvaluationError } from "~/reaction/error/ReactionEvaluationError";
import { ReactionAttemptLimit } from "~/reaction/constant/ReactionAttemptLimit";

interface Activation {
	readonly itemId: string;
	readonly itemUid: string;
	readonly reactionUid: string;
	readonly sequence: number;
}

const activationKeyFn = (activation: Activation) =>
	JSON.stringify([
		activation.itemId,
		activation.itemUid,
		activation.reactionUid,
		activation.sequence,
	]);

/** Observations share a frozen world; a waiting activation may attempt only once per fixed step. */
const observeReactionsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	attempted: ReadonlySet<string>,
) {
	const activations: Activation[] = [];
	const replacements = new Map<
		string,
		{
			readonly states: Record<string, ReactionStateSchema.Type>;
			readonly sequence: number;
		}
	>();
	let evaluations = 0;
	const owners = runtime.items
		.filter((item) => item.location.scope !== "stack" && (item.item.reactions?.length ?? 0) > 0)
		.sort((a, b) => a.id.localeCompare(b.id));
	for (const item of owners) {
		const { origin } = yield* readItemPhysicalContextFx({
			item,
			runtime,
		});
		let sequence = item.reactionSequence ?? 0;
		// Identical owner/context/snapshot reads expire with this wave; no invalidation registry exists.
		const answers = new Map<string, boolean>();
		for (const reaction of item.item.reactions ?? []) {
			const previous = item.reactions?.[reaction.uid];
			if (previous === undefined)
				return yield* new ReactionEvaluationError({
					itemId: item.id,
					reactionUid: reaction.uid,
					reason: "missing-state",
				});
			let active = answers.get(reaction.conditionUid);
			if (active === undefined) {
				const result = yield* evaluateConditionFx({
					conditionUid: reaction.conditionUid,
					definitions: item.item,
					subjectItemId: item.id,
					origin,
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtime),
					}),
				);
				active = result.active;
				answers.set(reaction.conditionUid, active);
				evaluations += 1;
			}
			let state = previous;
			if (!active && previous.status !== "armed")
				state = {
					status: "armed",
					sequence: previous.sequence,
				};
			else if (active && previous.status === "armed")
				state = {
					status: "waiting",
					sequence: ++sequence,
				};
			if (state !== previous) {
				const states = replacements.get(item.id)?.states ?? {
					...item.reactions,
				};
				states[reaction.uid] = state;
				replacements.set(item.id, {
					states,
					sequence,
				});
			}
			if (state.status !== "waiting") continue;
			const activation = {
				itemId: item.id,
				itemUid: item.item.uid,
				reactionUid: reaction.uid,
				sequence: state.sequence,
			};
			if (!attempted.has(activationKeyFn(activation))) activations.push(activation);
		}
	}
	return {
		evaluations,
		activations,
		runtime:
			replacements.size === 0
				? runtime
				: {
						...runtime,
						// Passive activation bookkeeping does not invalidate an in-flight player command token.
						items: runtime.items.map((item) => {
							const replacement = replacements.get(item.id);
							return replacement === undefined
								? item
								: {
										...item,
										reactions: replacement.states,
										reactionSequence: replacement.sequence,
									};
						}),
					},
	};
});

/** A removed/replaced form cannot receive the acknowledgement of its predecessor's attempt. */
const markActivationFn = (
	runtime: RuntimeSchema.Type,
	activation: Activation,
	status: "fired" | "faulted",
): RuntimeSchema.Type => {
	const item = runtime.items.find(
		(item) => item.id === activation.itemId && item.item.uid === activation.itemUid,
	);
	const state = item?.reactions?.[activation.reactionUid];
	if (item === undefined || state?.status !== "waiting" || state.sequence !== activation.sequence)
		return runtime;
	return {
		...runtime,
		items: runtime.items.map((candidate) =>
			candidate.id !== item.id
				? candidate
				: {
						...item,
						reactions: {
							...item.reactions,
							[activation.reactionUid]: {
								...state,
								status,
							},
						},
					},
		),
	};
};

export namespace settleReactionsFx {
	export interface Result extends RuntimeFactResult {
		readonly evaluations: number;
		readonly attempts: number;
		readonly waves: number;
		readonly limited: boolean;
	}
}

/** Tick closes all waves before final Counter limits; waiting has no Job, queue or retained input plan. */
export const settleReactionsFx = Effect.fn("settleReactionsFx")(function* (
	runtime: RuntimeSchema.Type,
) {
	const attempted = new Set<string>();
	let observed = yield* observeReactionsFx(runtime, attempted);
	const baseline = observed.runtime;
	const entry = observed.activations;
	const entryKeys = new Set(entry.map(activationKeyFn));
	let draft = baseline;
	const facts: EngineFact[] = [];
	let evaluations = observed.evaluations;
	let attempts = 0;
	let cascadeAttempts = 0;
	let waves = 1;
	while (observed.activations.length > 0) {
		let changed = false;
		for (const activation of observed.activations) {
			const item = draft.items.find(
				(item) => item.id === activation.itemId && item.item.uid === activation.itemUid,
			);
			if (item === undefined || item.location.scope === "stack") continue;
			const state = item.reactions?.[activation.reactionUid];
			if (state?.status !== "waiting" || state.sequence !== activation.sequence) continue;
			const key = activationKeyFn(activation);
			if (!entryKeys.has(key) && cascadeAttempts >= ReactionAttemptLimit) {
				const diagnostics = yield* Effect.serviceOption(ApplicationDiagnostics);
				const data = {
					...activation,
					attempts,
					cascadeAttempts,
					evaluations,
					waves,
					limit: ReactionAttemptLimit,
				};
				if (Option.isSome(diagnostics))
					yield* diagnostics.value.writeDiagnosticRecordFx({
						level: "warning",
						category: [
							"game",
							"reaction",
						],
						event: "reaction-cascade-rejected",
						data,
					});
				else yield* Effect.logWarning("Reaction cascade rejected", data);
				// Fault is distinct from successful firing. Entry windows stay quarantined until false,
				// while every speculative world change and later activation is discarded with the phase.
				return {
					runtime: entry.reduce(
						(state, activation) => markActivationFn(state, activation, "faulted"),
						baseline,
					),
					facts: [],
					evaluations,
					attempts,
					waves,
					limited: true,
				} satisfies settleReactionsFx.Result;
			}
			attempted.add(key);
			if (!entryKeys.has(key)) cascadeAttempts += 1;
			attempts += 1;
			const reaction = item.item.reactions?.find(({ uid }) => uid === activation.reactionUid);
			const candidates: attemptImmediateLineFx.Candidate[] = [];
			for (const { lineUid, weight } of reaction?.lines ?? []) {
				const line = item.item.lines.find((line) => line.uid === lineUid);
				if (line === undefined)
					return yield* new ReactionEvaluationError({
						itemId: item.id,
						reactionUid: activation.reactionUid,
						reason: "missing-line",
					});
				candidates.push({
					line,
					weight,
					executionUid: readItemLineUseUidFn({
						type: "reaction",
						uid: activation.reactionUid,
						lineUid,
					}),
				});
			}
			const { origin } = yield* readItemPhysicalContextFx({
				item,
				runtime: draft,
			});
			const applied = yield* attemptImmediateLineFx({
				item,
				candidates,
				origin,
				runtime: draft,
				randomSeed: JSON.stringify([
					"reaction-outcome",
					item.id,
					item.item.uid,
					activation.reactionUid,
					activation.sequence,
				]),
			});
			changed ||= applied.runtime !== draft;
			draft =
				applied.type === "success" || applied.type === "noop"
					? markActivationFn(applied.runtime, activation, "fired")
					: applied.runtime;
			facts.push(...applied.facts);
		}
		if (!changed) break;
		observed = yield* observeReactionsFx(draft, attempted);
		draft = observed.runtime;
		evaluations += observed.evaluations;
		waves += 1;
	}
	return {
		runtime: draft,
		facts,
		evaluations,
		attempts,
		waves,
		limited: false,
	} satisfies settleReactionsFx.Result;
});
