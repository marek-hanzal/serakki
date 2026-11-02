import { Effect, Result } from "effect";
import { match } from "ts-pattern";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { applyReceiveItemsRuntimeFx } from "~/item-apply-receive/fx/applyReceiveItemsRuntimeFx";
import { readDropItemPlanFx } from "~/item-interaction/fx/readDropItemPlanFx";
import { releaseItemMovementHoldRuntimeFx } from "~/item-interaction/fx/releaseItemMovementHoldRuntimeFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

const currentActorFn = (item: BoardRuntimeItemSchema.Type | undefined) =>
	item === undefined
		? null
		: {
				itemId: item.id,
				itemUid: item.item.uid,
				revision: item.revision,
				location: item.location,
			};

/** Resolves participants, chooses the operation and applies it under the one original Runtime write lock. */
export const dropItemFx = Effect.fn("dropItemFx")(function* (command: DropItemCommand) {
	const sourceItemId = command.source.itemId;
	const targetItemId =
		command.target.kind === "slot" ? command.target.occupant?.itemId : undefined;
	const rejectedFn = (
		reason: Extract<
			DropItemResult,
			{
				kind: "reject";
			}
		>["reason"],
	): DropItemResult => ({
		kind: "reject",
		reason,
		itemId: sourceItemId,
		...(targetItemId === undefined
			? {}
			: {
					targetItemId,
				}),
	});
	return yield* modifyRuntimeFx((currentRuntime) => {
		const rejectedFx = (result: DropItemResult) =>
			Effect.succeed([
				result,
				currentRuntime,
			] as const);
		const blockedFx = () => rejectedFx(rejectedFn("blocked"));
		return Effect.gen(function* () {
			const runtime = yield* releaseItemMovementHoldRuntimeFx({
				runtime: currentRuntime,
				itemId: sourceItemId,
				holdId: command.movementHoldId,
			});
			const plan = yield* readDropItemPlanFx({
				command,
				runtime,
			});
			return yield* match(plan)
				.with(
					{
						kind: "reject",
					},
					(plan) => rejectedFx(rejectedFn(plan.reason)),
				)
				.with(
					{
						kind: "ignored",
					},
					(plan) =>
						Effect.succeed([
							{
								kind: "ignored",
								reason: plan.reason,
								itemId: sourceItemId,
								location: command.source.location,
							} satisfies DropItemResult,
							currentRuntime,
						] as const),
				)
				.with(
					{
						kind: "move",
					},
					(plan) =>
						Effect.gen(function* () {
							const moved = yield* reviseRuntimeItemFx({
								item: {
									...plan.source,
									location: plan.location,
								},
							});
							return [
								{
									kind: "move",
									itemId: moved.id,
									revision: moved.revision,
									previousLocation: plan.source.location,
									location: moved.location,
								} satisfies DropItemResult,
								{
									...runtime,
									items: runtime.items.map((item) =>
										item.id === moved.id ? moved : item,
									),
								},
								[
									{
										type: "item:placed",
										itemId: moved.id,
										itemUid: moved.item.uid,
										originItemId: moved.id,
										previousLocation: plan.source.location,
										location: moved.location,
									} satisfies GameEventSchema.Type,
								],
							] as const;
						}),
				)
				.with(
					{
						kind: "swap",
					},
					(plan) =>
						Effect.gen(function* () {
							const source = yield* reviseRuntimeItemFx({
								item: {
									...plan.source,
									location: plan.target.location,
								},
							});
							const target = yield* reviseRuntimeItemFx({
								item: {
									...plan.target,
									location: plan.source.location,
								},
							});
							return [
								{
									kind: "swap",
									source: {
										itemId: source.id,
										revision: source.revision,
										previousLocation: plan.source.location,
										location: source.location,
									},
									target: {
										itemId: target.id,
										revision: target.revision,
										previousLocation: plan.target.location,
										location: target.location,
									},
								} satisfies DropItemResult,
								{
									...runtime,
									items: runtime.items.map((item) => {
										if (item.id === source.id) return source;
										return item.id === target.id ? target : item;
									}),
								},
								[
									{
										type: "item:swapped",
										sourceItemId: source.id,
										sourceItemUid: source.item.uid,
										targetItemId: target.id,
										targetItemUid: target.item.uid,
										sourceLocation: plan.source.location,
										targetLocation: plan.target.location,
									} satisfies GameEventSchema.Type,
								],
							] as const;
						}),
				)
				.with(
					{
						kind: "interaction",
					},
					(plan) =>
						Effect.gen(function* () {
							const [attempt, nextRuntime, facts] = yield* applyReceiveItemsRuntimeFx(
								{
									runtime,
									rollbackRuntime: currentRuntime,
									source: plan.source,
									target: plan.target,
								},
							);
							if (Result.isFailure(attempt))
								return [
									rejectedFn("blocked"),
									nextRuntime,
									facts,
								] as const;
							const interaction = attempt.success;
							return [
								{
									kind: "interaction",
									interactionUid: interaction.event.interactionUid,
									on: interaction.event.on,
									source: {
										itemId: interaction.sourceBefore.id,
										previousRevision: interaction.sourceBefore.revision,
										previousLocation: interaction.sourceBefore.location,
										current: currentActorFn(interaction.sourceAfter),
									},
									target: {
										itemId: interaction.targetBefore.id,
										itemUid: interaction.targetBefore.item.uid,
										previousRevision: interaction.targetBefore.revision,
										previousLocation: interaction.targetBefore.location,
										current: currentActorFn(interaction.targetAfter),
									},
								} satisfies DropItemResult,
								nextRuntime,
								facts,
							] as const;
						}),
				)
				.exhaustive();
		}).pipe(
			Effect.catchTags({
				ItemMovementHoldConflictError: () => rejectedFx(rejectedFn("stale-source")),
				CrossSpaceBoardOperationError: () => rejectedFx(rejectedFn("invalid-target")),
				InteractionRuleNotFoundError: () => rejectedFx(rejectedFn("invalid-target")),
				ItemNotFoundError: (error) =>
					rejectedFx(
						rejectedFn(error.itemId === targetItemId ? "stale-target" : "stale-source"),
					),
				OrderUnavailableError: blockedFx,
				InteractionUnavailableError: blockedFx,
				InputRunPlanInvalidError: blockedFx,
				DropDestinationUnavailableError: blockedFx,
				SpaceNotFoundError: blockedFx,
				ItemStatefulError: blockedFx,
				PlacementUnavailableError: blockedFx,
				JobOwnerBusyError: blockedFx,
				ItemJobScopedError: blockedFx,
				InteractionSameItemError: blockedFx,
			}),
		);
	});
});
