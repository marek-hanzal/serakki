import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { createLightingSourcesFx } from "~/lighting/fx/createLightingSourcesFx";
import { Effect, Option } from "effect";
import { match, P } from "ts-pattern";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { assertSpaceExecutionContextFx } from "~/space/fx/assertSpaceExecutionContextFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readSpaceExecutionOriginFn } from "~/space/fn/readSpaceExecutionOriginFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import { ReactionEvaluationError } from "~/reaction/error/ReactionEvaluationError";
import { ReactionAttemptLimit } from "~/reaction/constant/ReactionAttemptLimit";

type Identity =
	| {
			readonly type: "item";
			readonly itemId: string;
			readonly itemUid: string;
	  }
	| {
			readonly type: "space";
			readonly space: string;
			readonly generation: string;
	  };
interface Activation {
	readonly owner: Identity;
	readonly reactionUid: string;
	readonly sequence: number;
}
interface Owner {
	readonly identity: Identity;
	readonly definitions: ConditionDefinitions & {
		readonly lines: readonly LineSchema.Type[];
		readonly reactions?: readonly ReactionSchema.Type[];
	};
	readonly origin: BoardLocationSchema.Type;
	readonly states?: Readonly<Record<string, ReactionStateSchema.Type>>;
	readonly sequence: number;
	readonly subjectItemId?: string;
	/** Observation-only Item from this wave's exact Runtime; activations retain only identity. */
	readonly subject?: RuntimeItemSchema.Type;
}
const activationKeyFn = (activation: Activation) =>
	JSON.stringify([
		activation.owner,
		activation.reactionUid,
		activation.sequence,
	]);

/** An ephemeral observation carries an exact identity, never an Item-shaped Space or retained work. */
const readOwnerFx = Effect.fnUntraced(function* (identity: Identity, runtime: RuntimeSchema.Type) {
	return yield* match(identity)
		.with(
			{
				type: "item",
			},
			(identity) =>
				Effect.gen(function* () {
					const item = runtime.items.find(
						(item) => item.id === identity.itemId && item.item.uid === identity.itemUid,
					);
					if (item === undefined) return undefined;
					return {
						identity,
						definitions: item.item,
						origin: (yield* readItemPhysicalContextFx({
							item,
							runtime,
						})).origin,
						states: item.reactions,
						sequence: item.reactionSequence ?? 0,
						subjectItemId: item.id,
					} satisfies Owner;
				}),
		)
		.with(
			{
				type: "space",
			},
			(identity) =>
				Effect.gen(function* () {
					const state = runtime.spaceExecutionByInstance?.[identity.space];
					if (state === undefined || state.generation !== identity.generation)
						return undefined;
					const config = yield* GameConfigFx;
					const definition = config.spaces.find(
						({ uid }) => uid === runtime.spaceUidByInstance[identity.space],
					);
					if (definition === undefined) return undefined;
					yield* assertSpaceExecutionContextFx({
						definition,
						space: identity.space,
					});
					return {
						identity,
						definitions: definition,
						origin: readSpaceExecutionOriginFn({
							definition,
							space: identity.space,
						}),
						states: state.reactions,
						sequence: state.reactionSequence ?? 0,
						subjectItemId: undefined,
					} satisfies Owner;
				}),
		)
		.exhaustive();
});

const replaceOwnerStatesFn = (
	runtime: RuntimeSchema.Type,
	identity: Identity,
	states: Record<string, ReactionStateSchema.Type>,
	sequence: number,
): RuntimeSchema.Type =>
	match(identity)
		.with(
			{
				type: "item",
			},
			({ itemId, itemUid }) => ({
				...runtime,
				items: runtime.items.map((item) =>
					item.id !== itemId || item.item.uid !== itemUid
						? item
						: {
								...item,
								reactions: states,
								reactionSequence: sequence,
							},
				),
			}),
		)
		.with(
			{
				type: "space",
			},
			({ space, generation }) => {
				const state = runtime.spaceExecutionByInstance?.[space];
				return state?.generation !== generation
					? runtime
					: {
							...runtime,
							spaceExecutionByInstance: {
								...runtime.spaceExecutionByInstance,
								[space]: {
									...state,
									reactions: states,
									reactionSequence: sequence,
								},
							},
						};
			},
		)
		.exhaustive();

const readActivationStateFn = (runtime: RuntimeSchema.Type, activation: Activation) =>
	match(activation.owner)
		.with(
			{
				type: "item",
			},
			({ itemId, itemUid }) => {
				const item = runtime.items.find(
					(item) => item.id === itemId && item.item.uid === itemUid,
				);
				return item === undefined
					? undefined
					: {
							states: item.reactions,
							sequence: item.reactionSequence ?? 0,
						};
			},
		)
		.with(
			{
				type: "space",
			},
			({ space, generation }) => {
				const state = runtime.spaceExecutionByInstance?.[space];
				return state?.generation !== generation
					? undefined
					: {
							states: state.reactions,
							sequence: state.reactionSequence ?? 0,
						};
			},
		)
		.exhaustive();

/** A reset/replaced form cannot receive the acknowledgement of its predecessor's attempt. */
const markActivationFn = (
	runtime: RuntimeSchema.Type,
	activation: Activation,
	status: "fired" | "faulted",
): RuntimeSchema.Type => {
	const owner = readActivationStateFn(runtime, activation);
	const state = owner?.states?.[activation.reactionUid];
	if (
		owner === undefined ||
		state?.status !== "waiting" ||
		state.sequence !== activation.sequence
	)
		return runtime;
	return replaceOwnerStatesFn(
		runtime,
		activation.owner,
		{
			...owner.states,
			[activation.reactionUid]: {
				...state,
				status,
			},
		},
		owner.sequence,
	);
};

/** Cohort assembly is separate from activation observation; both use the same pinned world. */
const readOwnersFx = Effect.fnUntraced(function* (runtime: RuntimeSchema.Type) {
	const owners: Owner[] = [];
	for (const item of runtime.items
		.filter((item) => (item.item.reactions?.length ?? 0) > 0)
		.sort((a, b) => a.id.localeCompare(b.id))) {
		owners.push({
			identity: {
				type: "item",
				itemId: item.id,
				itemUid: item.item.uid,
			},
			definitions: item.item,
			origin: (yield* readItemPhysicalContextFx({
				item,
				runtime,
			})).origin,
			states: item.reactions,
			sequence: item.reactionSequence ?? 0,
			subjectItemId: item.id,
			subject: item,
		});
	}
	const config = yield* GameConfigFx;
	for (const [space, state] of Object.entries(runtime.spaceExecutionByInstance ?? {}).sort(
		([a], [b]) => a.localeCompare(b),
	)) {
		const definition = config.spaces.find(
			({ uid }) => uid === runtime.spaceUidByInstance[space],
		);
		if (definition === undefined || !definition.reactions?.length) continue;
		yield* assertSpaceExecutionContextFx({
			definition,
			space,
		});
		owners.push({
			identity: {
				type: "space",
				space,
				generation: state.generation,
			},
			definitions: definition,
			origin: readSpaceExecutionOriginFn({
				definition,
				space,
			}),
			states: state.reactions,
			sequence: state.reactionSequence ?? 0,
		});
	}
	return owners;
});

const observeOwnersFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	attempted: ReadonlySet<string>,
	owners: readonly Owner[],
) {
	const activations: Activation[] = [];
	const itemReplacements = new Map<
		string,
		{
			readonly states: Record<string, ReactionStateSchema.Type>;
			readonly sequence: number;
		}
	>();
	const spaceReplacements = new Map<
		string,
		{
			readonly states: Record<string, ReactionStateSchema.Type>;
			readonly sequence: number;
		}
	>();
	let evaluations = 0;
	for (const owner of owners) {
		const identity = owner.identity;
		let sequence = owner.sequence;
		let states: Record<string, ReactionStateSchema.Type> | undefined;
		// Same owner/context/snapshot reads expire with this wave; no invalidation registry exists.
		const answers = new Map<string, boolean>();
		for (const reaction of owner.definitions.reactions ?? []) {
			const previous = owner.states?.[reaction.uid];
			if (previous === undefined)
				return yield* new ReactionEvaluationError({
					...match(identity)
						.with(
							{
								type: "item",
							},
							({ itemId }) => ({
								itemId,
							}),
						)
						.with(
							{
								type: "space",
							},
							({ space }) => ({
								space,
							}),
						)
						.exhaustive(),
					reactionUid: reaction.uid,
					reason: "missing-state",
				});
			let active = answers.get(reaction.conditionUid);
			if (active === undefined) {
				active = (yield* evaluateConditionFx({
					conditionUid: reaction.conditionUid,
					definitions: owner.definitions,
					subjectItemId: owner.subjectItemId,
					subject: owner.subject,
					origin: owner.origin,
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
					...owner.states,
				};
				states[reaction.uid] = state;
			}
			if (state.status !== "waiting") continue;
			const activation = {
				owner: identity,
				reactionUid: reaction.uid,
				sequence: state.sequence,
			};
			if (!attempted.has(activationKeyFn(activation))) activations.push(activation);
		}
		if (states !== undefined)
			match(identity)
				.with(
					{
						type: "item",
					},
					({ itemId }) =>
						itemReplacements.set(itemId, {
							states,
							sequence,
						}),
				)
				.with(
					{
						type: "space",
					},
					({ space }) =>
						spaceReplacements.set(space, {
							states,
							sequence,
						}),
				)
				.exhaustive();
	}
	return {
		evaluations,
		activations,
		runtime:
			itemReplacements.size === 0 && spaceReplacements.size === 0
				? runtime
				: {
						...runtime,
						items:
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
									}),
						...(spaceReplacements.size === 0
							? {}
							: {
									spaceExecutionByInstance: Object.fromEntries(
										Object.entries(runtime.spaceExecutionByInstance ?? {}).map(
											([space, state]) => {
												const replacement = spaceReplacements.get(space);
												return [
													space,
													replacement === undefined
														? state
														: {
																...state,
																reactions: replacement.states,
																reactionSequence:
																	replacement.sequence,
															},
												];
											},
										),
									),
								}),
					},
	};
});

/** Every wave pins one world. Item IDs precede Space instance IDs, and authored Reaction order stays stable. */
const observeReactionsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	attempted: ReadonlySet<string>,
) {
	const owners = yield* readOwnersFx(runtime);
	const queryCandidates = yield* createItemQueryCandidatesFx(runtime);
	const lightingSources = yield* createLightingSourcesFx(runtime);
	// Bind once per observation wave, not per Condition. This scope ends before
	// sequential Line attempts; their live drafts and later waves need fresh reads.
	return yield* observeOwnersFx(runtime, attempted, owners).pipe(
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

/** All Item/Space waves share the one Tick budget and unpublished draft before final Counter limits. */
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
			const owner = yield* readOwnerFx(activation.owner, draft);
			const state = owner?.states?.[activation.reactionUid];
			if (
				owner === undefined ||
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
				// Reject the entire speculative mixed cascade and quarantine its entry windows until false.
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
			const reaction = owner.definitions.reactions?.find(
				({ uid }) => uid === activation.reactionUid,
			);
			const candidates: attemptImmediateLineFx.Candidate[] = [];
			for (const { lineUid, weight } of reaction?.lines ?? []) {
				const line = owner.definitions.lines.find(({ uid }) => uid === lineUid);
				if (line === undefined)
					return yield* new ReactionEvaluationError({
						...match(activation.owner)
							.with(
								{
									type: "item",
								},
								({ itemId }) => ({
									itemId,
								}),
							)
							.with(
								{
									type: "space",
								},
								({ space }) => ({
									space,
								}),
							)
							.exhaustive(),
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
			const applied = yield* attemptImmediateLineFx({
				definitions: owner.definitions,
				...match(activation.owner)
					.with(
						{
							type: "item",
						},
						({ itemId }) => ({
							subjectItemId: itemId,
						}),
					)
					.with(
						{
							type: "space",
						},
						({ space, generation }) => ({
							spaceExecution: {
								space,
								generation,
							},
						}),
					)
					.exhaustive(),
				candidates,
				origin: owner.origin,
				runtime: draft,
				randomSeed: match(activation.owner)
					.with(
						{
							type: "item",
						},
						({ itemId, itemUid }) =>
							JSON.stringify([
								"reaction-outcome",
								itemId,
								itemUid,
								activation.reactionUid,
								activation.sequence,
							]),
					)
					.with(
						{
							type: "space",
						},
						({ space, generation }) =>
							JSON.stringify([
								"space-reaction-outcome",
								space,
								generation,
								activation.reactionUid,
								activation.sequence,
							]),
					)
					.exhaustive(),
			});
			changed ||= applied.runtime !== draft;
			draft = match(applied)
				.with(
					{
						type: P.union("success", "noop"),
					},
					({ runtime }) => markActivationFn(runtime, activation, "fired"),
				)
				.otherwise(({ runtime }) => runtime);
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
