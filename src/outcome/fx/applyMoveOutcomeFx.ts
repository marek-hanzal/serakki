import type { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InputContextError } from "~/production-input/error/InputContextError";
import type { MergeUnavailableError } from "~/item-merge/error/MergeUnavailableError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { InfluenceNotFoundError } from "~/influence/error/InfluenceNotFoundError";
import type { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { Effect, Random } from "effect";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";
import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import { ItemJobScopedError } from "~/game-runtime/error/ItemJobScopedError";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import type { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readGridLocationKeyFn } from "~/item-location/fn/readGridLocationKeyFn";
import { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import { makeMergeRandomFx } from "~/item-merge/fx/makeMergeRandomFx";
import { readMergeVisitKeyFn } from "~/item-merge/fn/readMergeVisitKeyFn";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

type MoveOutcomeError =
	| AtmosphereTransitionError
	| MergeUnavailableError
	| DropTargetReferenceError
	| OrderReferenceError
	| OrderUnavailableError
	| OutcomeContextError
	| DropDestinationUnavailableError
	| CounterEvaluationError
	| ItemLineUseNotFoundError
	| ConditionEvaluationError
	| InfluenceNotFoundError
	| ItemJobScopedError
	| ItemNotFoundError
	| ItemNotOnBoardError
	| ItemNotOnGridError
	| ItemStatefulError
	| JobOwnerBusyError
	| PlacementUnavailableError
	| LineNotFoundError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputContextError
	| InputRunPlanInvalidError
	| JobNotFoundError
	| JobNotReadyError
	| JobQueueFullError
	| SpaceNotFoundError
	| ItemOutcomeMergeUnavailableError
	| ItemStackDepthExceededError;

/** Picks one legal Board cell uniformly, then uses canonical movement or directional merge settlement. */
export const applyMoveOutcomeFx: (props: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}) => Effect.Effect<
	RuntimeFactResult,
	MoveOutcomeError,
	GameConfigFx | RuntimeFx | MergeRuntimeFx | ItemStackFx
> = Effect.fn("applyMoveOutcomeFx")(function* ({
	outcome,
	runtime,
	visitedMerges = new Set<string>(),
}: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}) {
	const source = runtime.items.find(
		(item): item is BoardRuntimeItemSchema.Type =>
			item.id === outcome.ownerItemId && item.location.scope === "board",
	);
	// A held identity remains in its canonical cell and can still receive merges.
	// Suppress its own Move before spending cascade allowance or gameplay randomness.
	if (source?.movementHoldId !== undefined)
		return {
			runtime,
			facts: [],
		};
	const admitMoveFx = yield* OutcomeCascadeFx;
	if (admitMoveFx === undefined)
		return yield* withOutcomeCascadeFx(
			applyMoveOutcomeFx({
				outcome,
				runtime,
				visitedMerges,
			}),
		);
	// Exhaustion stops only further Move evaluations. The already admitted
	// merge and its remaining non-Move outcomes still settle atomically.
	if (!(yield* admitMoveFx))
		return {
			runtime,
			facts: [],
		};

	if (source === undefined)
		return {
			runtime,
			facts: [],
		};
	const geometry = yield* readBoardGeometryFx({
		runtime,
		space: source.location.space,
	});
	const occupied = new Map<string, BoardRuntimeItemSchema.Type>(
		runtime.items
			.filter((item): item is BoardRuntimeItemSchema.Type => item.location.scope === "board")
			.map(
				(item) =>
					[
						readGridLocationKeyFn(item.location),
						item,
					] as const,
			),
	);
	const claimed = new Set(
		readGridLocationClaimsFn({
			runtime,
		}).map((claim) => readGridLocationKeyFn(claim.location)),
	);
	const candidates: {
		location: BoardLocationSchema.Type;
		target?: BoardRuntimeItemSchema.Type;
		ruleIndex?: number;
		receiverOwned?: boolean;
	}[] = readBoardLocationsFn({
		geometry,
		space: source.location.space,
	}).flatMap((location) => {
		if (
			!matchesBoardDistanceFn({
				location,
				origin: source.location,
				distance: outcome.distance,
			})
		)
			return [];
		const key = readGridLocationKeyFn(location);
		const target = occupied.get(key);
		if (target === undefined)
			return claimed.has(key)
				? []
				: [
						{
							location,
						},
					];
		const sourceRuleIndex =
			source.item.merge?.findIndex(
				(rule) =>
					rule.on === "dragged" &&
					selectItemsFn({
						items: [
							target.item,
						],
						selector: rule.target,
					}).length > 0,
			) ?? -1;
		const receiverOwned = sourceRuleIndex < 0;
		const ruleIndex = receiverOwned
			? (target.item.merge?.findIndex((rule) => rule.on === "received") ?? -1)
			: sourceRuleIndex;
		const rule = receiverOwned
			? target.item.merge?.[ruleIndex]
			: source.item.merge?.[ruleIndex];
		return rule === undefined ||
			visitedMerges.has(
				readMergeVisitKeyFn({
					source,
					target,
					rule,
					ruleIndex,
				}),
			)
			? []
			: [
					{
						location,
						target,
						ruleIndex,
						receiverOwned,
					},
				];
	});
	if (candidates.length === 0)
		return {
			runtime,
			facts: [],
		};
	// Draw without replacement. A selector match can still fail canonical Merge
	// admission (such as a busy owner); retry the remaining cells so every
	// executable destination has the same eventual probability.
	while (candidates.length > 0) {
		const index = yield* Random.nextIntBetween(0, candidates.length, {
			halfOpen: true,
		});
		const [selected] = candidates.splice(index, 1);
		if (selected.target === undefined) {
			const moved = yield* reviseRuntimeItemFx({
				item: {
					...source,
					location: selected.location,
				},
			});
			return {
				runtime: {
					...runtime,
					items: runtime.items.map((item) => (item.id === source.id ? moved : item)),
				},
				facts: [
					{
						type: GameEventEnumSchema.enum.ItemMoved,
						itemId: source.id,
						itemUid: source.item.uid,
						previousLocation: source.location,
						location: selected.location,
					},
					{
						type: GameEventEnumSchema.enum.ItemPlaced,
						itemId: source.id,
						itemUid: source.item.uid,
						originItemId: source.id,
						previousLocation: source.location,
						location: selected.location,
					},
				] satisfies EngineFact[],
			};
		}
		const target = yield* readBoardRuntimeItemByIdFx({
			itemId: selected.target.id,
			runtime,
		});
		const rule = selected.receiverOwned
			? target.item.merge?.[selected.ruleIndex ?? -1]
			: source.item.merge?.[selected.ruleIndex ?? -1];
		if (rule === undefined) continue;
		const merge = yield* MergeRuntimeFx;
		const merged = yield* makeMergeRandomFx({
			program: merge.applyFx({
				rule,
				ruleIndex: selected.ruleIndex ?? -1,
				runtime,
				source,
				target,
				visitedMerges: new Set([
					...visitedMerges,
					readMergeVisitKeyFn({
						source,
						target,
						rule,
						ruleIndex: selected.ruleIndex ?? -1,
					}),
				]),
			}),
			rule,
			ruleIndex: selected.ruleIndex ?? -1,
			source,
			target,
		}).pipe(
			Effect.catchTags({
				ItemStatefulError: () => Effect.succeed(undefined),
				JobOwnerBusyError: () => Effect.succeed(undefined),
				DropDestinationUnavailableError: (error) =>
					rule.on === "received" ? Effect.succeed(undefined) : Effect.fail(error),
			}),
		);
		if (merged === undefined) continue;
		return {
			runtime: merged.runtime,
			facts: [
				{
					type: GameEventEnumSchema.enum.ItemMoved,
					itemId: source.id,
					itemUid: source.item.uid,
					previousLocation: source.location,
					location: selected.location,
				},
				{
					type: GameEventEnumSchema.enum.ItemMerged,
					space: source.location.space,
					sourceItemId: source.id,
					sourceItemUid: source.item.uid,
					targetItemId: target.id,
					targetItemUid: target.item.uid,
					targetLocation: target.location,
					mergeUid: rule.uid,
					on: rule.on,
					via: "move",
				},
				...merged.facts,
			] satisfies EngineFact[],
		};
	}
	return {
		runtime,
		facts: [],
	};
});
