import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { createLightingSourcesFx } from "~/lighting/fx/createLightingSourcesFx";
import { Effect, Option } from "effect";
import { isMatching, P } from "ts-pattern";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import { ReactionEvaluationError } from "~/reaction/error/ReactionEvaluationError";
import { ReactionAttemptLimit } from "~/reaction/constant/ReactionAttemptLimit";
import { readRuntimeSpaceItemsFx } from "~/game-runtime/fx/readRuntimeSpaceItemsFx";

interface Activation {
	readonly owner: {
		readonly type: "item";
		readonly itemId: string;
		readonly itemUid: string;
	};
	readonly reactionUid: string;
	readonly sequence: number;
}
const activationKeyFn = (activation: Activation) =>
	JSON.stringify([
		activation.owner,
		activation.reactionUid,
		activation.sequence,
	]);

/** Activations re-resolve the exact live Item before attempting or acknowledging work. */
const readOwnerSlotFx = Effect.fnUntraced(function* (
	identity: Activation["owner"],
	runtime: RuntimeSchema.Type,
) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	return (
		runtimeItemIndex?.findSlotFn(runtime.items, identity.itemId, identity.itemUid) ??
		runtime.items.findIndex(
			(item) => item.id === identity.itemId && item.item.uid === identity.itemUid,
		)
	);
});

/** A reset/replaced form cannot receive the acknowledgement of its predecessor's attempt. */
const markStatesFn = (
	states: Readonly<Record<string, ReactionStateSchema.Type>> | undefined,
	activation: Activation,
	status: "fired" | "faulted",
) => {
	const state = states?.[activation.reactionUid];
	if (state?.status !== "waiting" || state.sequence !== activation.sequence) return undefined;
	return {
		...states,
		[activation.reactionUid]: {
			...state,
			status,
		},
	};
};

const markActivationFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	activation: Activation,
	status: "fired" | "faulted",
) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const index = yield* readOwnerSlotFx(activation.owner, runtime);
	const item = runtime.items[index];
	if (item === undefined) return runtime;
	const states = markStatesFn(item.reactions, activation, status);
	if (states === undefined) return runtime;
	// Keep acknowledgement visible to the next Outcome's terminal Item snapshot.
	// A native copy avoids another predicate pass over the world for every acknowledgement.
	const items = runtime.items.slice();
	items[index] = {
		...item,
		reactions: states,
		reactionSequence: item.reactionSequence ?? 0,
	};
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		...runtime,
		items,
	};
});

/** Cohort assembly is separate from activation observation; both use the same pinned world. */
const readOwnersFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	return (yield* readRuntimeSpaceItemsFx(runtime, spaces))
		.filter((item) => (item.item.reactions?.length ?? 0) > 0)
		.sort((a, b) => a.id.localeCompare(b.id));
});

const observeOwnersFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	attempted: ReadonlySet<string>,
	owners: readonly RuntimeItemSchema.Type[],
) {
	const activations: Activation[] = [];
	const itemReplacements = new Map<
		string,
		{
			readonly states: Record<string, ReactionStateSchema.Type>;
			readonly sequence: number;
		}
	>();
	let evaluations = 0;
	for (const owner of owners) {
		const identity = {
			type: "item" as const,
			itemId: owner.id,
			itemUid: owner.item.uid,
		};
		let sequence = owner.reactionSequence ?? 0;
		let states: Record<string, ReactionStateSchema.Type> | undefined;
		// Same owner/context/snapshot reads expire with this wave; no invalidation registry exists.
		const answers = new Map<string, boolean>();
		for (const reaction of owner.item.reactions ?? []) {
			const previous = owner.reactions?.[reaction.uid];
			if (previous === undefined)
				return yield* new ReactionEvaluationError({
					itemId: owner.id,
					reactionUid: reaction.uid,
					reason: "missing-state",
				});
			let active = answers.get(reaction.conditionUid);
			if (active === undefined) {
				active = (yield* evaluateConditionFx({
					explain: false,
					conditionUid: reaction.conditionUid,
					definitions: owner.item,
					subjectItemId: owner.id,
					subject: owner,
					origin: owner.location,
				})).active;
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
				states ??= {
					...owner.reactions,
				};
				states[reaction.uid] = state;
			}
			if (state.status !== "waiting") continue;
			const activation = {
				owner: identity,
				reactionUid: reaction.uid,
				sequence: state.sequence,
			};
			// biome-ignore lint/plugin/review-if-heavy-block: Each preceding guard owns a distinct eligibility or state transition. The final check admits an activation only once per settlement.
			if (!attempted.has(activationKeyFn(activation))) activations.push(activation);
		}
		if (states !== undefined)
			itemReplacements.set(owner.id, {
				states,
				sequence,
			});
	}
	const items =
		itemReplacements.size === 0
			? runtime.items
			: runtime.items.map((item) => {
					const replacement = itemReplacements.get(item.id);
					return replacement === undefined
						? item
						: {
								...item,
								reactions: replacement.states,
								reactionSequence: replacement.sequence,
							};
				});
	if (items !== runtime.items) {
		const runtimeItemIndex = Option.getOrUndefined(
			yield* Effect.serviceOption(RuntimeItemIndexFx),
		);
		runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	}
	return {
		evaluations,
		activations,
		runtime:
			items === runtime.items
				? runtime
				: {
						...runtime,
						items,
					},
	};
});

/** Every wave pins one world in stable Item-ID and authored Reaction order. */
const observeReactionsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	attempted: ReadonlySet<string>,
	spaces?: ReadonlySet<string>,
) {
	const queryCandidates = yield* createItemQueryCandidatesFx(runtime);
	const lightingSources = yield* createLightingSourcesFx(runtime);
	// Bind once per observation wave, not per Condition. This scope ends before
	// sequential Outcome attempts; their live drafts and later waves need fresh reads.
	return yield* Effect.gen(function* () {
		const owners = yield* readOwnersFx(runtime, spaces);
		return yield* observeOwnersFx(runtime, attempted, owners);
	}).pipe(
		Effect.provideService(ItemQueryCandidatesFx, queryCandidates),
		Effect.provideService(LightingSourcesFx, lightingSources),
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});

export namespace settleReactionsFx {
	export interface Result extends RuntimeFactResult {
		readonly evaluations: number;
		readonly attempts: number;
		readonly waves: number;
		readonly limited: boolean;
	}
}

const attemptReactionFx = Effect.fnUntraced(function* (
	owner: RuntimeItemSchema.Type,
	activation: Activation,
	runtime: RuntimeSchema.Type,
) {
	const { reactionUid, sequence } = activation;
	const reaction = owner.item.reactions?.find(({ uid }) => uid === reactionUid);
	const context = {
		definitions: owner.item,
		origin: owner.location,
		subject: owner,
		randomSeed: JSON.stringify([
			"reaction-outcome",
			owner.id,
			owner.item.uid,
			reactionUid,
			sequence,
		]),
	};
	if (reaction === undefined)
		return {
			type: "unavailable",
			runtime,
			facts: [],
		} satisfies attemptOutcomePlanFx.Result;
	return yield* attemptOutcomePlanFx({
		...context,
		outcome: reaction,
		available: reaction.available,
		runtime,
	});
});

/** All Item waves share the same Tick budget and unpublished draft. */
export const settleReactionsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	const attempted = new Set<string>();
	let observed = yield* observeReactionsFx(runtime, attempted, spaces);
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
			const owner = draft.items[yield* readOwnerSlotFx(activation.owner, draft)];
			const state = owner?.reactions?.[activation.reactionUid];
			if (
				owner === undefined ||
				(spaces !== undefined && !spaces.has(owner.location.space)) ||
				state?.status !== "waiting" ||
				state.sequence !== activation.sequence
			)
				continue;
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
				let quarantined = baseline;
				for (const entryActivation of entry)
					quarantined = yield* markActivationFx(quarantined, entryActivation, "faulted");
				return {
					runtime: quarantined,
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
			const applied = yield* attemptReactionFx(owner, activation, draft);
			changed ||= applied.runtime !== draft;
			draft = applied.runtime;
			if (
				isMatching(
					{
						type: P.union("success", "noop"),
					},
					applied,
				)
			)
				draft = yield* markActivationFx(draft, activation, "fired");
			facts.push(...applied.facts);
		}
		if (!changed) break;
		observed = yield* observeReactionsFx(draft, attempted, spaces);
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
