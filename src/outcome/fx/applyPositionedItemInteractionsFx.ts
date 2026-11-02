import { Effect, Random } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { InteractionRandomSeedFx } from "~/item-apply-receive/context/InteractionRandomSeedFx";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";
import { readInteractionVisitKeyFn } from "~/item-apply-receive/fn/readInteractionVisitKeyFn";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import { resolveInteractionRuleFx } from "~/item-apply-receive/fx/resolveInteractionRuleFx";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";
import { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";

const rejectInteractionFx = (cause: ItemOutcomeInteractionUnavailableError["cause"]) =>
	Effect.fail(
		new ItemOutcomeInteractionUnavailableError({
			cause,
		}),
	);

/** Complete ordinary quantity placement precedes one Apply/Receive of its first identity against the addressed target. */
export const applyPositionedItemInteractionsFx = Effect.fn("applyPositionedItemInteractionsFx")(
	function* ({
		placement,
		target,
		runtime,
		visitedInteractions = new Set<string>(),
	}: {
		readonly placement: PlacementPlan;
		readonly target: BoardRuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}) {
		const spawned = placement.spawn[0];
		const source = runtime.items.find(
			(item): item is BoardRuntimeItemSchema.Type =>
				item.id === spawned?.id && item.location.scope === "board",
		);
		if (
			source === undefined ||
			source.id === target.id ||
			source.location.space !== target.location.space
		)
			return {
				runtime,
				moveSelectionChanges: [],
				facts: [],
			};
		const admitFx = yield* OutcomeCascadeFx;
		const resolved = yield* resolveInteractionRuleFx({
			source,
			target,
		}).pipe(Effect.catchTag("InteractionRuleNotFoundError", () => Effect.succeed(undefined)));
		if (resolved === undefined)
			return {
				runtime,
				moveSelectionChanges: [],
				facts: [],
			};
		const visit = readInteractionVisitKeyFn({
			source,
			target,
			rule: resolved.rule,
			ruleIndex: resolved.index,
		});
		if (visitedInteractions.has(visit))
			return {
				runtime,
				moveSelectionChanges: [],
				facts: [],
			};
		if (admitFx === undefined || !(yield* admitFx))
			return {
				runtime,
				moveSelectionChanges: [],
				facts: [],
			};
		const interacted = yield* makeInteractionRandomFx({
			program: (yield* InteractionRuntimeFx).applyFx({
				runtime,
				source,
				target,
				rule: resolved.rule,
				ruleIndex: resolved.index,
				visitedInteractions: new Set([
					...visitedInteractions,
					visit,
				]),
			}),
			source,
			target,
			rule: resolved.rule,
			ruleIndex: resolved.index,
		}).pipe(
			Effect.provideService(InteractionRandomSeedFx, Random.next),
			Effect.catchTags({
				ItemStatefulError: rejectInteractionFx,
				InteractionUnavailableError: rejectInteractionFx,
				InputRunPlanInvalidError: rejectInteractionFx,
				DropDestinationUnavailableError: rejectInteractionFx,
				JobOwnerBusyError: rejectInteractionFx,
				SpaceNotFoundError: rejectInteractionFx,
				MoveBlockedError: rejectInteractionFx,
			}),
		);
		return {
			moveSelectionChanges: interacted.moveSelectionChanges ?? [],
			runtime: interacted.runtime,
			facts: [
				{
					type: "item:interacted",
					space: source.location.space,
					sourceItemId: source.id,
					sourceItemUid: source.item.uid,
					targetItemId: target.id,
					targetItemUid: target.item.uid,
					targetLocation: target.location,
					interactionUid: resolved.rule.uid,
					on: resolved.rule.on,
					via: "placement",
				} satisfies EngineFact,
				...interacted.facts,
			],
		};
	},
	withOutcomeCascadeFx,
);
