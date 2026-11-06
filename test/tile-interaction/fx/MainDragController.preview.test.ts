import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { createDragActor } from "./MainDragController.test/actors";
import {
	createItem,
	item,
	mountController,
	pointer,
	setSwapTarget,
} from "./MainDragController.test/fixture";

describe("main drag published previews", () => {
	it("admits pickup of a cancelled Swap target only after it lands", () => {
		const target = createItem("target", 1);
		const mounted = mountController({
			targetItems: [
				target,
			],
		});
		const actor = mounted.actors.get(target.id);
		if (actor === undefined) throw new Error("Expected a Swap target.");
		Effect.runSync(mounted.controller.attachActorFx(actor));
		setSwapTarget(mounted, target);
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		actor.container.position.z = 9.9;
		mounted.isSwapLiftActive.mockReturnValue(true);
		mounted.stage.emit("pointercancel", pointer(30, 20));

		mounted.stage.emit("pointerdown", pointer(30, 20));
		mounted.stage.emit("globalpointermove", pointer(50, 20));
		mounted.flushFrame();
		expect(actor.dragging).toBe(false);
		expect(actor.container.position.z).toBe(9.9);

		actor.container.position.z = 0;
		mounted.stage.emit("pointerdown", pointer(30, 20));
		mounted.stage.emit("globalpointermove", pointer(50, 20));
		mounted.flushFrame();
		expect(actor.dragging).toBe(true);
		Effect.runSync(mounted.controller.closeFx);
	});

	it("uses Worker assistance identities before newborn publication and clears them on cancellation", () => {
		const target = createItem("target", 1);
		const unrelated = createItem("unrelated", 2);
		const mounted = mountController({
			targetItems: [
				target,
				unrelated,
			],
		});
		mounted.setAssistance(true, [
			item.id,
			target.id,
			"relevant:newborn",
		]);
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		Effect.runSync(mounted.controller.refreshAssistanceFx);
		expect(mounted.actors.get(target.id)?.assistanceOpacity).toBe(1);
		expect(mounted.actors.get(unrelated.id)?.assistanceOpacity).toBe(0.5);
		const born = createDragActor(createItem("newborn", 3));
		const relevant = createDragActor(createItem("relevant:newborn", 4));
		Effect.runSync(mounted.controller.prepareActorAssistanceFx(born));
		Effect.runSync(mounted.controller.prepareActorAssistanceFx(relevant));
		expect(born.assistanceOpacity).toBe(0.5);
		expect(relevant.assistanceOpacity).toBe(1);
		const admitted = mounted.animations.length;
		Effect.runSync(mounted.controller.refreshAssistanceFx);
		expect(mounted.animations).toHaveLength(admitted);
		Effect.runSync(mounted.controller.cancelInteractionFx);
		expect(mounted.actors.get(unrelated.id)?.assistanceOpacity).toBe(1);
		Effect.runSync(mounted.controller.closeFx);
	});

	it("accepts a refreshed preview without resending a stable target and ignores stale target revisions", () => {
		const target = createItem("target", 1);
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
			badgeCount: 3,
			progressRatio: 0.4,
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
