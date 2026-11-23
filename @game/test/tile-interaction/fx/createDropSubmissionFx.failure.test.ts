import { Deferred, Effect } from "effect";
import { expect, it } from "vitest";
import { createItem, flushMicrotasks, mountController } from "./MainDragController.test/fixture";
const ActorIds = {
	second: 10023,
};

it("keeps overlapping drop settlements isolated when a later result precedes a retired request", async () => {
	const firstGate = Effect.runSync(Deferred.make<void>());
	const secondGate = Effect.runSync(Deferred.make<void>());
	const secondItem = createItem(ActorIds.second, 2);
	const mounted = mountController({
		targetItems: [
			secondItem,
		],
		dropResultFx: (command) =>
			command.source.itemId === secondItem.id
				? Deferred.await(secondGate).pipe(
						Effect.as({
							kind: "reject",
							itemId: secondItem.id,
							reason: "invalid-target",
						}),
					)
				: Deferred.await(firstGate).pipe(
						Effect.andThen(
							Effect.fail({
								code: "interaction-retired",
								message: "Retired",
							}),
						),
					),
	});
	const secondActor = mounted.actors.get(secondItem.id);
	if (secondActor === undefined) throw new Error("Missing second actor");
	await mounted.beginGestureFn(1);
	await mounted.beginGestureFn(2, secondItem);
	for (const [interactionId, actor] of [
		[
			1,
			mounted.actor,
		],
		[
			2,
			secondActor,
		],
	] as const)
		Effect.runSync(
			mounted.dropSubmission.submitFx({
				actor,
				interactionId,
				commandTarget: {
					kind: "slot",
					location: actor.item.location,
					occupant: null,
				},
				sourceItem: actor.item,
				onReturnSettledFn: mounted.onReturnSettledFn,
			}),
		);
	Effect.runSync(Deferred.succeed(secondGate, undefined));
	await flushMicrotasks();
	expect(Effect.runSync(mounted.dropPresentation.isPendingActorFx(secondItem.id))).toBe(false);
	expect(Effect.runSync(mounted.dropPresentation.isPendingActorFx(mounted.actor.item.id))).toBe(
		true,
	);
	expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();
	Effect.runSync(Deferred.succeed(firstGate, undefined));
	await flushMicrotasks();
	expect(Effect.runSync(mounted.dropPresentation.isPendingActorFx(mounted.actor.item.id))).toBe(
		false,
	);
	expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();
	expect(mounted.onPendingDropChange.mock.calls).toEqual([
		[
			true,
		],
		[
			false,
		],
	]);
	expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
	Effect.runSync(mounted.controller.closeFx);
});
