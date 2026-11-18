import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";
import {
	flushMicrotasks,
	item,
	mountController,
	pointer,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";
const Uids = {
	definitionTransformed: 1034,
};

describe("main drag controller: motion", () => {
	it("keeps a held item and its release target at a stationary pointer after camera movement", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		const initialX = mounted.actor.container.position.x;
		const initialY = mounted.actor.container.position.y;

		// This queued sample belongs to the old camera and must not overwrite the refresh.
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.stage.container.position.set(-80, -40, 0);
		Effect.runSync(
			mounted.controller.refreshPointerFx({
				x: 30,
				y: 20,
			}),
		);
		expect(mounted.actor.container.position.x).toBe(initialX + 80);
		expect(mounted.actor.container.position.y).toBe(initialY + 40);
		expect(mounted.dropTargetReads.at(-1)).toEqual({
			x: 110,
			y: 60,
		});
		const readsAfterRefresh = mounted.dropTargetReads.length;
		mounted.flushFrame();
		expect(mounted.dropTargetReads).toHaveLength(readsAfterRefresh);
		expect(mounted.actor.container.position.x).toBe(initialX + 80);

		mounted.stage.emit("pointerup", pointer(30, 20));
		await flushMicrotasks();
		expect(mounted.dropTargetReads.at(-1)).toEqual({
			x: 110,
			y: 60,
		});
		expect(mounted.onDrop).toHaveBeenCalledOnce();
		Effect.runSync(mounted.controller.closeFx);
	});

	it("does not promote a press or refresh another pointer when the camera moves", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.container.position.set(-80, -40, 0);
		Effect.runSync(
			mounted.controller.refreshPointerFx({
				pointerId: 1,
				x: 10,
				y: 20,
			}),
		);
		expect(mounted.startCursorGrab).not.toHaveBeenCalled();
		expect(mounted.dropTargetReads).toHaveLength(0);

		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		const reads = mounted.dropTargetReads.length;
		Effect.runSync(
			mounted.controller.refreshPointerFx({
				pointerId: 2,
				x: 90,
				y: 20,
			}),
		);
		expect(mounted.dropTargetReads).toHaveLength(reads);
		Effect.runSync(mounted.controller.closeFx);
	});

	it.each([
		"isPoseActive",
		"isTraveling",
	] as const)(
		"blocks clicks and drags while %s owns the pose, then admits a new gesture",
		async (owner) => {
			const mounted = mountController();
			mounted[owner].mockReturnValue(true);

			mounted.actorEvents.emit("pointerdown", pointer(10, 20));
			mounted.stage.emit("pointerup", pointer(10, 20));
			mounted.actorEvents.emit("pointerdown", pointer(10, 20));
			mounted.stage.emit("globalpointermove", pointer(30, 20));
			mounted.stage.emit("pointerup", pointer(30, 20));
			await flushMicrotasks();
			expect(mounted.onActivate).not.toHaveBeenCalled();
			expect(mounted.onDrop).not.toHaveBeenCalled();
			expect(mounted.startCursorGrab).not.toHaveBeenCalled();
			expect(mounted.cancelAnimation).not.toHaveBeenCalled();

			mounted[owner].mockReturnValue(false);
			mounted.actorEvents.emit("pointerdown", pointer(10, 20));
			mounted.stage.emit("pointerup", pointer(10, 20));
			await flushMicrotasks();
			expect(mounted.onActivate).toHaveBeenCalledOnce();
		},
	);

	it("discards a pressed gesture if canonical motion starts before release", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.isPoseActive.mockReturnValue(true);
		mounted.stage.emit("pointerup", pointer(30, 20));
		await flushMicrotasks();
		expect(mounted.onActivate).not.toHaveBeenCalled();
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.startCursorGrab).not.toHaveBeenCalled();
		expect(mounted.releasePointerCapture).toHaveBeenCalledWith(1);
	});

	it("discards a queued click when a Board transition blocks interaction after release", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("pointerup", pointer(10, 20));
		Effect.runSync(mounted.controller.setInteractionBlockedFx(true));

		await flushMicrotasks();

		expect(mounted.onActivate).not.toHaveBeenCalled();
		Effect.runSync(mounted.controller.setInteractionBlockedFx(false));
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("pointerup", pointer(10, 20));
		await flushMicrotasks();
		expect(mounted.onActivate).toHaveBeenCalledOnce();
		Effect.runSync(mounted.controller.closeFx);
	});

	it.each([
		"before release",
		"after release",
	] as const)(
		"does not retarget a click to a same-ID actor replaced %s",
		async (replacementTime) => {
			const mounted = mountController();
			mounted.actorEvents.emit("pointerdown", pointer(10, 20));
			const replacement = createDragActor(item);
			if (replacementTime === "before release") mounted.actors.set(item.id, replacement);
			mounted.stage.emit("pointerup", pointer(10, 20));
			if (replacementTime === "after release") mounted.actors.set(item.id, replacement);

			await flushMicrotasks();

			expect(mounted.onActivate).not.toHaveBeenCalled();
			expect(mounted.onDrop).not.toHaveBeenCalled();
			Effect.runSync(mounted.controller.closeFx);
		},
	);

	it.each([
		"queued activation",
		"drag admission",
	] as const)("retires a retained press before %s when the Item transforms", async (boundary) => {
		const mounted = mountController();
		mounted.setOccupant(item);
		mounted.stage.emit("globalpointermove", pointer(10, 20));
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		if (boundary === "queued activation") mounted.stage.emit("pointerup", pointer(10, 20));
		const transformed = {
			...item,
			itemUid: Uids.definitionTransformed,
			shortcutAvailable: true,
		} satisfies TileActorItem;
		mounted.canonicalItems.set(item.id, transformed);
		mounted.setItem(transformed);
		if (boundary === "drag admission") {
			mounted.setOccupant(transformed);
			mounted.stage.emit("globalpointermove", pointer(30, 20));
			mounted.flushFrame();
			expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
				expect.objectContaining({
					type: ItemHoverEvent,
					detail: "action",
				}),
			);
		}

		await flushMicrotasks();

		expect(mounted.onActivate).not.toHaveBeenCalled();
		expect(mounted.requests).toHaveLength(0);
		expect(mounted.startCursorGrab).not.toHaveBeenCalled();
		expect(mounted.releasePointerCapture).toHaveBeenCalledWith(1);
		Effect.runSync(mounted.controller.closeFx);
	});

	it("activates the latest projected item and immediately admits another click", async () => {
		const mounted = mountController();
		let resolveFirstActivation: (() => void) | undefined;
		mounted.onActivate.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					resolveFirstActivation = resolve;
				}),
		);
		const completedInstantRun = {
			...item,
			artworkScale: 0.9,
			running: false,
		} satisfies TileActorItem;

		mounted.stage.emit("globalpointermove", pointer(10, 20));
		mounted.actorEvents.emit("pointerdown", {
			...pointer(10, 20, 0),
			shiftKey: true,
		});
		const readsAtPress = mounted.dropTargetReads.length;
		mounted.flushFrame();
		expect(mounted.dropTargetReads).toHaveLength(readsAtPress);
		mounted.stage.emit("pointerup", pointer(10, 20, 0));
		mounted.canonicalItems.set(item.id, completedInstantRun);
		await flushMicrotasks();

		expect(mounted.onActivate).toHaveBeenCalledWith(
			completedInstantRun,
			"primary",
			expect.anything(),
		);

		mounted.setItem(completedInstantRun);
		mounted.actorEvents.emit("pointerdown", {
			...pointer(10, 20, 0),
			shiftKey: true,
		});
		mounted.stage.emit("pointerup", pointer(10, 20, 0));
		await flushMicrotasks();

		expect(mounted.onActivate).toHaveBeenCalledTimes(2);
		resolveFirstActivation?.();
	});
});
