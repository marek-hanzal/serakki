import type { ItemHeldError } from "~/game-runtime/error/ItemHeldError";
import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { match } from "ts-pattern";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { Effect, Option, Random } from "effect";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readInteractionRuleFn } from "~/item-apply-receive/fn/readInteractionRuleFn";
import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

type MoveOutcomeError =
	| ItemHeldError
	| MoveBlockedError
	| AtmosphereTransitionError
	| InteractionUnavailableError
	| OrderReferenceError
	| OrderUnavailableError
	| OutcomeContextError
	| DropDestinationUnavailableError
	| CounterEvaluationError
	| ProductionLineNotFoundError
	| ConditionEvaluationError
	| ItemNotFoundError
	| JobOwnerBusyError
	| PlacementUnavailableError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputRunPlanInvalidError
	| SpaceNotFoundError;

import { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import { readMovePathFn } from "~/item-move/fn/readMovePathFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";

/** One invocation uses its authored destination and plans once, then admits one step or one captured interaction. */
export const applyMoveOutcomeFx: (props: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly admitMoveFx?: Effect.Effect<boolean>;
}) => Effect.Effect<
	RuntimeFactResult,
	MoveOutcomeError,
	GameConfigFx | RuntimeFx | OutcomeRuntimeFx
> = Effect.fnUntraced(function* ({
	outcome,
	runtime,
	admitMoveFx,
}: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly admitMoveFx?: Effect.Effect<boolean>;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const ownerIndex =
		runtimeItemIndex?.findSlotFn(runtime.items, outcome.ownerItemId) ??
		runtime.items.findIndex(({ id }) => id === outcome.ownerItemId);
	const owner = runtime.items[ownerIndex];
	if (owner === undefined || owner.item.uid !== outcome.ownerItemUid)
		return {
			runtime,
			facts: [],
		};
	yield* assertItemAvailableFx(owner);
	const source = owner;
	if (admitMoveFx !== undefined && !(yield* admitMoveFx))
		return {
			runtime,
			facts: [],
		};
	const targetSelector = outcome.target;
	const ticket = yield* Random.next;
	const stepSeed = `serakki:move-step:v1:${ticket}`;
	const draft = runtime;
	const geometry = yield* readBoardGeometryFx({
		runtime: draft,
		space: source.location.space,
	});
	const shared = Option.getOrUndefined(yield* Effect.serviceOption(ItemQueryCandidatesFx));
	// A standalone Move needs only its Space's direct roots.
	let population: Readonly<RuntimeSchema.Type["items"]>;
	if (shared?.runtime === draft) {
		population = yield* targetSelector === undefined
			? shared.readNearbyBoardFx(source.location)
			: shared.readFx(source.location.space);
	} else if (runtimeItemIndex === undefined) {
		population = draft.items.filter((item) => item.location.space === source.location.space);
	} else {
		const ordinals =
			runtimeItemIndex.readPopulationFn(draft.items).bySpace.get(source.location.space) ?? [];
		population = ordinals.map((index) => draft.items[index]);
	}
	// Wander reads only adjacent cells, including the orthogonal claims that block corner cutting.
	const local = population.filter(
		(item) =>
			item.location.space === source.location.space &&
			item.id !== source.id &&
			(targetSelector !== undefined ||
				(Math.abs(item.location.position.x - source.location.position.x) <= 1 &&
					Math.abs(item.location.position.y - source.location.position.y) <= 1)),
	);
	const endpoints: readMovePathFn.Target[] = [];
	for (const target of local) {
		if (!isItemAvailableFn(target)) continue;
		const selected =
			targetSelector === undefined
				? readInteractionRuleFn({
						source: source.item,
						target: target.item,
					}) !== undefined
				: matchesItemSelectorFn({
						item: target.item,
						selector: targetSelector,
					});
		if (selected)
			endpoints.push({
				itemId: target.id,
				position: target.location.position,
			});
	}
	const plan = readMovePathFn({
		geometry,
		origin: source.location.position,
		claims: local.map(({ location }) => location.position),
		goal:
			targetSelector === undefined
				? {
						type: "wander",
						contacts: endpoints,
					}
				: {
						type: "nearest",
						targets: endpoints,
					},
	});
	const step = yield* match(plan)
		.with(
			{
				type: "target",
			},
			({ step }) => Effect.succeed(step),
		)
		.with(
			{
				type: "wander",
			},
			({ steps }) =>
				steps.length === 0
					? Effect.succeed(undefined)
					: Random.nextIntBetween(0, steps.length, {
							halfOpen: true,
						}).pipe(
							Effect.map((index) => steps[index]),
							Random.withSeed(stepSeed),
						),
		)
		.with(
			{
				type: "blocked",
			},
			() => Effect.succeed(undefined),
		)
		.exhaustive();
	const blockedFx = (reason: MoveBlockedError["reason"]) =>
		Effect.fail(
			new MoveBlockedError({
				itemId: source.id,
				itemUid: source.item.uid,
				reason,
			}),
		);
	if (
		step === undefined ||
		!isSpaceCellFn({
			geometry,
			position: step.position,
		})
	)
		return yield* blockedFx("no-route");
	const location: BoardLocationSchema.Type = {
		space: source.location.space,
		position: step.position,
	};
	if (step.contactItemId === undefined) {
		const moved = yield* reviseRuntimeItemFx({
			item: {
				...source,
				location,
			},
		});
		// Route reads preserve this exact draft's Item slots.
		const items = draft.items.slice();
		items[ownerIndex] = moved;
		runtimeItemIndex?.shareTopologyFn(draft.items, items);
		return {
			runtime: {
				...draft,
				items,
			},
			facts: [
				{
					type: GameEventEnumSchema.enum.ItemMoved,
					itemId: source.id,
					itemUid: source.item.uid,
					previousLocation: source.location,
					location,
				},
				{
					type: GameEventEnumSchema.enum.ItemPlaced,
					itemId: source.id,
					itemUid: source.item.uid,
					originItemId: source.id,
					previousLocation: source.location,
					location,
				},
			] satisfies EngineFact[],
		};
	}
	// A nearby endpoint can alias an earlier distant occurrence in an invalid draft.
	// Resolve against the original Space population to preserve first-occurrence behavior.
	const contactPopulation = targetSelector === undefined ? draft.items : local;
	const target = contactPopulation.find(
		({ id, location }) => id === step.contactItemId && location.space === source.location.space,
	);
	if (target === undefined) return yield* blockedFx("no-route");
	const selected = readInteractionRuleFn({
		source: source.item,
		target: target.item,
	});
	if (selected === undefined) return yield* blockedFx("no-interaction");
	// Selection grants one attempt, never readiness probes or alternative targets after rejection.
	const interacted = yield* makeInteractionRandomFx({
		program: (yield* OutcomeRuntimeFx).applyInteractionFx({
			runtime: draft,
			source: source,
			target,
			rule: selected.rule,
			ruleIndex: selected.index,
		}),
		source: source,
		target,
		rule: selected.rule,
		ruleIndex: selected.index,
	});
	return {
		runtime: interacted.runtime,
		facts: [
			{
				type: GameEventEnumSchema.enum.ItemMoved,
				itemId: source.id,
				itemUid: source.item.uid,
				previousLocation: source.location,
				location,
			},
			{
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				targetLocation: target.location,
				interactionUid: selected.rule.uid,
				on: selected.rule.on,
				via: "move",
			},
			...interacted.facts,
		] satisfies EngineFact[],
	};
});
