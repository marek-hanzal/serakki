import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import {
	createItem,
	item,
	mountController,
	pointer,
	setSwapTarget,
} from "./MainDragController.test/fixture";
const ActorIds = {
	target: 10024,
};

describe("main drag published previews", () => {
	it("accepts a refreshed preview without resending a stable target and ignores stale target revisions", () => {
		const target = createItem(ActorIds.target, 1);
		const mounted = mountController({
			targetItems: [
				target,
			],
		});
		setSwapTarget(mounted, target);
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.targets).toHaveLength(1);
		expect(mounted.animations).toContainEqual(
			expect.objectContaining({
				actor: mounted.actors.get(target.id),
				channel: "swap-lift",
				toZ: expect.any(Number),
			}),
		);
		const refreshedTarget = {
			...target,
			artworkScale: 0.9,
			jobProgress: {
				remainingMs: 600,
				durationMs: 1_000,
			},
		};
		mounted.canonicalItems.set(target.id, refreshedTarget);
		setSwapTarget(mounted, refreshedTarget);
		mounted.publishPreviewFn("reject");
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();
		expect(mounted.targets).toHaveLength(1);
		expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBe("reject");
		expect(
			mounted.animations.filter(({ channel }) => channel === "swap-lift").at(-1),
		).toMatchObject({
			actor: mounted.actors.get(target.id),
			toZ: 0,
		});
		mounted.setCommandTarget({
			kind: "slot",
			location: {
				...item.location,
				position: {
					x: 2,
					y: 0,
				},
			},
			occupant: null,
		});
		mounted.stage.emit("globalpointermove", pointer(31, 20));
		mounted.flushFrame();
		expect(mounted.targets).toHaveLength(2);
		mounted.publishDragFn({
			interactionId: 1,
			state: "active",
			sourceItemId: mounted.actor.item.id,
			targetRevision: 1,
			preview: {
				kind: "interaction",
			},
			assistance: {
				enabled: false,
				candidateItemIds: [],
			},
		});
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();
		expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBeNull();
		expect(mounted.actor.dragging).toBe(true);
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: "drag",
			}),
		);
		mounted.publishDragFn({
			interactionId: 1,
			state: "invalidated",
			reason: "source-moved",
		});
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: null,
			}),
		);
		Effect.runSync(mounted.controller.closeFx);
	});
});
