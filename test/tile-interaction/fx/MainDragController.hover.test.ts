import { Effect } from "effect";
import { expect, it } from "vitest";

import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { item, keyboard, mountController, pointer } from "./MainDragController.test/fixture";

it("refreshes stationary hover from live action readiness and retires it with interaction ownership", () => {
	const mounted = mountController();
	for (const x of [
		10,
		14,
		19,
	])
		mounted.actorEvents.emit("pointermove", pointer(x, 20));
	expect(mounted.hitActorReads).not.toHaveBeenCalled();
	expect(mounted.dropTargetReads).toEqual([]);
	mounted.flushFrame();
	expect(mounted.hitActorReads).toHaveBeenCalledOnce();
	expect(mounted.dropTargetReads).toEqual([
		{
			x: 19,
			y: 20,
		},
	]);
	expect(mounted.hoverFeedback).toHaveBeenLastCalledWith(
		expect.objectContaining({
			kind: "slot",
			x: 1,
			y: 0,
		}),
	);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "grab",
		}),
	);
	const direct = {
		...item,

		running: false,
		shortcutAvailable: true,
	} satisfies TileActorItem;
	mounted.setItem(direct);
	mounted.setOccupant(direct);
	Effect.runSync(
		mounted.controller.refreshHoverAtFx({
			x: 10,
			y: 20,
		}),
	);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	const hoverCallsBeforeDrag = mounted.hoverFeedback.mock.calls.length;
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	mounted.flushFrame();
	expect(mounted.hoverFeedback).toHaveBeenCalledTimes(hoverCallsBeforeDrag);
	expect(
		mounted.dispatchCanvasEvent.mock.calls.slice(-2).map(([event]) => [
			event.type,
			event.detail,
		]),
	).toEqual([
		[
			ItemDragEvent,
			"move",
		],
		[
			ItemHoverEvent,
			null,
		],
	]);
	mounted.isPoseActive.mockReturnValue(true);
	mounted.stage.emit("pointercancel", pointer(30, 20));
	expect(
		mounted.dispatchCanvasEvent.mock.calls.slice(-2).map(([event]) => [
			event.type,
			event.detail,
		]),
	).toEqual([
		[
			ItemHoverEvent,
			"action",
		],
		[
			ItemDragEvent,
			null,
		],
	]);
	const callsDuringReturn = mounted.dispatchCanvasEvent.mock.calls.length;
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenCalledTimes(callsDuringReturn);
	mounted.setOccupant(null);
	mounted.stage.emit("globalpointermove", pointer(60, 20));
	mounted.flushFrame();
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: null,
		}),
	);
	mounted.isPoseActive.mockReturnValue(false);
	mounted.setOccupant(direct);
	mounted.isTraveling.mockReturnValue(true);
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	mounted.isTraveling.mockReturnValue(false);
	Effect.runSync(
		mounted.controller.refreshPointerFx({
			x: 10,
			y: 20,
		}),
	);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	const readsBeforeBlock = mounted.hitActorReads.mock.calls.length;
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	Effect.runSync(mounted.controller.setInteractionBlockedFx(true));
	mounted.flushFrame();
	expect(mounted.hitActorReads).toHaveBeenCalledTimes(readsBeforeBlock);
	expect(mounted.hoverFeedback).toHaveBeenLastCalledWith(null);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: null,
		}),
	);
	Effect.runSync(mounted.controller.setInteractionBlockedFx(false));
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.hoverFeedback).toHaveBeenLastCalledWith(
		expect.objectContaining({
			kind: "slot",
			x: 1,
			y: 0,
		}),
	);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	const readsBeforeLeave = mounted.hitActorReads.mock.calls.length;
	mounted.stage.emit("globalpointermove", pointer(40, 20));
	mounted.actorEvents.emit("pointerleave", pointer(10, 20));
	mounted.flushFrame();
	expect(mounted.hitActorReads).toHaveBeenCalledTimes(readsBeforeLeave);
	expect(mounted.hoverFeedback).toHaveBeenLastCalledWith(null);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: null,
		}),
	);
	mounted.actorEvents.emit("pointerenter", pointer(10, 20));
	Effect.runSync(mounted.controller.closeFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: null,
		}),
	);
	const retiredCalls = mounted.dispatchCanvasEvent.mock.calls.length;
	mounted.keyboardTarget.emit(keyboard("Control"));
	mounted.actorEvents.emit("pointerenter", pointer(10, 20));
	mounted.flushFrame();
	expect(mounted.dispatchCanvasEvent).toHaveBeenCalledTimes(retiredCalls);
});
