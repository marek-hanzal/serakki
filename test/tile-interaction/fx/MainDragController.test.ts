import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import {
	item,
	createItem,
	mountController,
	gestureTestState,
	pointer,
	previewTestState as previewState,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: pointer", () => {
	it.each([
		{
			button: 1,
			ctrlKey: false,
			shiftKey: false,
			intent: "primary",
		},
		{
			button: 0,
			ctrlKey: true,
			shiftKey: false,
			intent: "fill-default-line-queue",
		},
	])("maps ordinary item clicks to $intent", async ({ button, ctrlKey, shiftKey, intent }) => {
		const mounted = mountController();
		mounted.actor.item = {
			...mounted.actor.item,
			shortcutAvailable: false,
		};
		const press = {
			...pointer(10, 20, button),
			ctrlKey,
			shiftKey,
		};
		mounted.actorEvents.emit("pointerdown", press);
		mounted.stage.emit("pointerup", pointer(10, 20, button));
		await Promise.resolve();
		expect(mounted.onActivate).toHaveBeenCalledExactlyOnceWith(
			mounted.actor.item,
			intent,
			expect.anything(),
		);
		if (button === 1) expect(press.preventDefault).toHaveBeenCalledOnce();
	});

	it("keeps the drag threshold in screen pixels and submits world coordinates after zoom and pan", () => {
		const mounted = mountController();
		gestureTestState.acquire.mockImplementationOnce(() => {
			Effect.runSync(mounted.controller.requestRefreshFx);
		});
		mounted.stage.container.scale.set(0.5);
		mounted.stage.container.position.set(100, 200);
		mounted.actorEvents.emit("pointerdown", pointer(105, 210));
		mounted.stage.emit("globalpointermove", pointer(107, 210));
		mounted.flushFrame();
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.dispatchCanvasEvent).not.toHaveBeenCalled();
		mounted.stage.emit("globalpointermove", pointer(135, 210));
		mounted.flushFrame();
		expect(mounted.actor.container.x).toBe(70);
		// A synchronous gesture publication must refresh from this move, not the original press.
		mounted.flushFrame();
		expect(mounted.actor.container.x).toBe(70);
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: "move",
				bubbles: true,
			}),
		);
		mounted.stage.emit("pointerup", pointer(140, 215));
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: null,
			}),
		);
		expect(mounted.dropTargetReads.at(-1)).toEqual({
			x: 80,
			y: 30,
		});
		expect(mounted.onDrop).toHaveBeenCalledOnce();
		expect(mounted.onActivate).not.toHaveBeenCalled();
	});

	it("keeps an origin ghost from the drag threshold through a cancelled return", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(14, 20));
		mounted.flushFrame();
		expect(mounted.beginOriginGhost).not.toHaveBeenCalled();

		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.beginOriginGhost).toHaveBeenCalledExactlyOnceWith(mounted.actor);

		mounted.stage.emit("pointercancel", pointer(30, 20));
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: null,
			}),
		);
		expect(mounted.settleOriginGhost).not.toHaveBeenCalled();
		const returnAnimation = mounted.animations.at(-1);
		if (returnAnimation === undefined) throw new Error("Expected a return animation.");
		returnAnimation.onCompleteFn?.();
		expect(mounted.settleOriginGhost).toHaveBeenCalledExactlyOnceWith(mounted.actor);
	});

	it("cleans up a scheduled drag failure before reporting it", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.actor.dragging).toBe(true);

		mounted.reportCriticalFailureFn.mockImplementationOnce(() => {
			expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
				expect.objectContaining({
					type: ItemDragEvent,
					detail: null,
				}),
			);
			expect(mounted.actor.dragging).toBe(false);
			expect(mounted.finishCursorGrab).toHaveBeenCalledOnce();
		});
		const failure = new Error("target facts failed");
		mounted.setTargetFactsFailure(failure);
		mounted.stage.emit("globalpointermove", pointer(40, 20));
		mounted.flushFrame();

		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-presentation",
			failure,
		);
	});

	it("refreshes a stable target preview when exact source facts change", () => {
		const target = createItem("target", 1);
		const mounted = mountController({
			targetItems: [
				target,
			],
		});
		mounted.setOccupant(target);
		previewState.kind = "interaction";
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(previewState.reads).toBe(1);
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: "interaction",
			}),
		);
		expect(
			mounted.animations.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: mounted.actors.get(target.id),
			toFactor: 1.08,
		});
		previewState.kind = "swap";
		mounted.publishPreviewFn();

		const nextItem = {
			...item,
			revision: "revision:log:updated",
		} satisfies TileActorItem;
		mounted.canonicalItems.set(item.id, nextItem);
		mounted.setItem(nextItem);
		mounted.stage.emit("globalpointermove", pointer(31, 20));
		mounted.flushFrame();

		expect(previewState.reads).toBe(1);
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: "swap",
			}),
		);
		expect(
			mounted.animations.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: mounted.actors.get(target.id),
			toFactor: 1,
		});
		previewState.kind = "reject";
		mounted.publishPreviewFn();
		const unavailable = {
			...nextItem,
			revision: "revision:log:unavailable",
		};
		mounted.canonicalItems.set(item.id, unavailable);
		mounted.setItem(unavailable);
		mounted.stage.emit("globalpointermove", pointer(32, 20));
		mounted.flushFrame();
		expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({
				type: ItemDragEvent,
				detail: "reject",
			}),
		);
		// Non-interaction previews retire the earlier target response; the cursor retains their meaning.
		expect(
			mounted.animations.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: mounted.actors.get(target.id),
			toFactor: 1,
		});
	});

	it("cancels a held drag when its canonical source disappears", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.actor.dragging).toBe(true);

		mounted.canonicalItems.delete(item.id);
		mounted.stage.emit("globalpointermove", pointer(40, 20));
		mounted.flushFrame();

		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.releasePointerCapture).toHaveBeenCalledWith(1);
		expect(mounted.onDrop).not.toHaveBeenCalled();
	});

	it("flushes the exact release coordinates before submitting and cancels the stale frame", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.stage.emit("globalpointermove", pointer(55, 20));

		mounted.stage.emit("pointerup", pointer(90, 35));

		expect(mounted.actor.container).toMatchObject({
			x: 90,
			y: 35,
		});
		expect(mounted.dropTargetReads.at(-1)).toEqual({
			x: 90,
			y: 35,
		});
		expect(mounted.onDrop).toHaveBeenCalledOnce();
		const targetReadCount = mounted.dropTargetReads.length;
		mounted.flushFrame();
		expect(mounted.dropTargetReads).toHaveLength(targetReadCount);
	});

	it.each([
		"detach",
		"block",
	] as const)("cancels stale scheduled pointer work on %s", (action) => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(70, 20));

		// biome-ignore lint/plugin/no-switch: Each cancellation variant performs a different imperative lifecycle action before common assertions.
		switch (action) {
			case "detach":
				Effect.runSync(mounted.controller.detachActorFx(mounted.actor));
				break;
			case "block":
				Effect.runSync(mounted.controller.setInteractionBlockedFx(true));
				break;
		}
		mounted.flushFrame();

		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.onDrop).not.toHaveBeenCalled();
	});
});
