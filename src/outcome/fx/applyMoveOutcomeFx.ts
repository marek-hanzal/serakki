import type { LineSelectionLockConflictError } from "~/outcome/error/LineSelectionLockConflictError";

import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { match } from "ts-pattern";
import type { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InputContextError } from "~/production-input/error/InputContextError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { Effect, Option, Random } from "effect";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";
import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";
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
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readInteractionRuleFn } from "~/item-apply-receive/fn/readInteractionRuleFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import { readInteractionVisitKeyFn } from "~/item-apply-receive/fn/readInteractionVisitKeyFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

type MoveOutcomeError =
	| MoveBlockedError
	| LineSelectionLockConflictError
	| AtmosphereTransitionError
	| InteractionUnavailableError
	| DropTargetReferenceError
	| OrderReferenceError
	| OrderUnavailableError
	| OutcomeContextError
	| DropDestinationUnavailableError
	| CounterEvaluationError
	| ItemLineUseNotFoundError
	| ConditionEvaluationError
	| ItemJobScopedError
	| ItemNotFoundError
	| ItemNotOnBoardError
	| ItemNotOnGridError
	| ItemStatefulError
	| JobOwnerBusyError
	| PlacementUnavailableError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputContextError
	| InputRunPlanInvalidError
	| JobNotFoundError
	| JobNotReadyError
	| JobQueueFullError
	| SpaceNotFoundError
	| ItemOutcomeInteractionUnavailableError;

import { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import { readMovePathFn } from "~/item-move/fn/readMovePathFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";

/** One invocation uses its authored destination and plans once, then admits one step or one captured interaction. */
export const applyMoveOutcomeFx: (props: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedInteractions?: ReadonlySet<string>;
}) => Effect.Effect<
	RuntimeFactResult,
	MoveOutcomeError,
	GameConfigFx | RuntimeFx | InteractionRuntimeFx
> = Effect.fnUntraced(function* ({
	outcome,
	runtime,
	visitedInteractions = new Set<string>(),
}: {
	readonly outcome: ResolvedOutcome.Move;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedInteractions?: ReadonlySet<string>;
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
	if (owner.movementHoldId !== undefined)
		return yield* new MoveBlockedError({
			itemId: owner.id,
			itemUid: owner.item.uid,
			reason: "held",
		});
	const source = Option.getOrUndefined(narrowBoardRuntimeItemFn(owner));
	if (source === undefined)
		return yield* new MoveBlockedError({
			itemId: owner.id,
			itemUid: owner.item.uid,
			reason: "not-on-board",
		});
	const admitFx = yield* OutcomeCascadeFx;
	if (admitFx === undefined)
		return yield* withOutcomeCascadeFx(
			applyMoveOutcomeFx({
				outcome,
				runtime,
				visitedInteractions,
			}),
		);
	// This existing causal allowance retires an unadmitted recursive tail; it is not a path-search limit.
	if (!(yield* admitFx))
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
	// Held material is neither a route obstacle nor a contact target.
	let population: Readonly<RuntimeSchema.Type["items"]>;
	// biome-ignore lint/plugin/review-if-heavy-block: Reuse requires the exact runtime snapshot. Indexed and scan fallbacks must still supply the same Space roots.
	if (shared?.runtime === draft) {
		population = yield* shared.readFx(source.location.space);
	} else if (runtimeItemIndex === undefined) {
		population = draft.items.filter(
			(item) => readPhysicalRootOriginFn(item.location)?.space === source.location.space,
		);
	} else {
		const ordinals =
			runtimeItemIndex.readPopulationFn(draft.items).bySpace.get(source.location.space) ?? [];
		population = ordinals.map((index) => draft.items[index]);
	}
	const local = population.filter(
		(item): item is BoardRuntimeItemSchema.Type =>
			item.location.scope === "board" &&
			item.location.space === source.location.space &&
			item.id !== source.id,
	);
	const claims = readGridLocationClaimsFn({
		runtime: draft,
		items: population,
	}).filter(
		(claim) => claim.location.space === source.location.space && claim.itemId !== source.id,
	);
	const contacts: readMovePathFn.Target[] = [];
	const targets: readMovePathFn.Target[] = [];
	for (const target of local) {
		if (targetSelector !== undefined) {
			if (
				matchesItemSelectorFn({
					item: target.item,
					selector: targetSelector,
				})
			)
				targets.push({
					itemId: target.id,
					position: target.location.position,
				});
		} else if (
			Math.abs(target.location.position.x - source.location.position.x) <= 1 &&
			Math.abs(target.location.position.y - source.location.position.y) <= 1 &&
			readInteractionRuleFn({
				source: source.item,
				target: target.item,
			}) !== undefined
		)
			contacts.push({
				itemId: target.id,
				position: target.location.position,
			});
	}
	const plan = readMovePathFn({
		geometry,
		origin: source.location.position,
		claims: claims.map(({ location }) => location.position),
		goal:
			targetSelector === undefined
				? {
						type: "wander",
						contacts,
					}
				: {
						type: "nearest",
						targets,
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
		scope: "board",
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
	const target = local.find(({ id }) => id === step.contactItemId);
	if (target === undefined) return yield* blockedFx("no-route");
	const selected = readInteractionRuleFn({
		source: source.item,
		target: target.item,
	});
	if (selected === undefined) return yield* blockedFx("no-interaction");
	const visit = readInteractionVisitKeyFn({
		source: source,
		target,
		rule: selected.rule,
		ruleIndex: selected.index,
	});
	// Reentry retires only this causal tail; the admitted interaction still finishes its siblings.
	if (visitedInteractions.has(visit))
		return {
			runtime,
			facts: [],
		};
	// Selection grants one attempt, never readiness probes or alternative targets after rejection.
	const interacted = yield* makeInteractionRandomFx({
		program: (yield* InteractionRuntimeFx).applyFx({
			runtime: draft,
			source: source,
			target,
			rule: selected.rule,
			ruleIndex: selected.index,
			visitedInteractions: new Set([
				...visitedInteractions,
				visit,
			]),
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
