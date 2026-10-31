import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { item, keyboard, mountController, pointer } from "./MainDragController.test/fixture";

it("refreshes stationary hover from live action readiness and retires it with interaction ownership", () => {
	const mounted = mountController();
	mounted.actorEvents.emit("pointerenter", pointer(10, 20));
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "grab",
		}),
	);
	const direct = {
		...item,
		ui: "direct",
		running: false,
		primaryAction: {
			kind: "enqueue-default-line",
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:default",
			}),
			canEnqueue: true,
			queue: {
				available: true,
				capacity: 3,
				used: 1,
			},
		},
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
	mounted.setItem({
		...direct,
		running: true,
	});
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "wait",
		}),
	);
	mounted.setItem(direct);
	Effect.runSync(mounted.controller.refreshHoverFx);
	const normal = {
		...direct,
		ui: "default",
	} satisfies TileActorItem;
	mounted.setItem(normal);
	mounted.setOccupant(normal);
	Effect.runSync(mounted.controller.refreshHoverFx);
	const hoverKindFn = () => mounted.dispatchCanvasEvent.mock.lastCall?.[0].detail;
	expect(hoverKindFn()).toBe("grab");
	const shift = {
		...keyboard("Shift"),
		shiftKey: true,
	};
	const ctrl = {
		...keyboard("Control"),
		ctrlKey: true,
		shiftKey: true,
	};
	mounted.keyboardTarget.emit(shift);
	expect(hoverKindFn()).toBe("action");
	mounted.keyboardTarget.emit(ctrl);
	expect(hoverKindFn()).toBe("queue");
	mounted.setItem({
		...normal,
		running: true,
	});
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(hoverKindFn()).toBe("queue");
	mounted.keyboardTarget.emit(shift, "keyup");
	expect(hoverKindFn()).toBe("action");
	mounted.keyboardTarget.emit(keyboard("Shift"), "keyup");
	expect(hoverKindFn()).toBe("wait");
	mounted.setItem({
		...normal,
		running: true,
		primaryAction: {
			...normal.primaryAction,
			canEnqueue: false,
		},
	});
	mounted.keyboardTarget.emit(ctrl);
	expect(hoverKindFn()).toBe("wait");
	mounted.setItem(normal);
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(hoverKindFn()).toBe("queue");
	mounted.keyboardTarget.emit({
		...ctrl,
		altKey: true,
		key: "Alt",
	});
	expect(hoverKindFn()).toBe("grab");
	mounted.keyboardTarget.emit(ctrl, "keyup");
	expect(hoverKindFn()).toBe("queue");
	mounted.setItem({
		...normal,
		primaryAction: {
			...normal.primaryAction,
			canEnqueue: false,
		},
	});
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(hoverKindFn()).toBe("grab");
	mounted.setItem(normal);
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(hoverKindFn()).toBe("queue");
	mounted.keyboardTarget.emit(keyboard("blur"), "blur");
	expect(hoverKindFn()).toBe("grab");
	mounted.stage.emit("globalpointermove", {
		...pointer(10, 20),
		ctrlKey: true,
	});
	expect(hoverKindFn()).toBe("queue");
	mounted.actorEvents.emit("pointerdown", {
		...pointer(10, 20),
		ctrlKey: true,
	});
	mounted.keyboardTarget.emit(keyboard("Control"), "keyup");
	expect(hoverKindFn()).toBe("queue");
	mounted.stage.emit("pointerup", pointer(10, 20));
	expect(hoverKindFn()).toBe("grab");
	mounted.stage.emit("globalpointermove", pointer(10, 20));
	expect(hoverKindFn()).toBe("grab");
	mounted.setItem(direct);
	mounted.setOccupant(direct);
	Effect.runSync(mounted.controller.refreshHoverFx);
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	mounted.stage.emit("pointerup", pointer(10, 20));
	mounted.setItem({
		...direct,
		primaryAction: {
			...direct.primaryAction,
			canEnqueue: false,
		},
	});
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "grab",
		}),
	);
	mounted.setItem(direct);
	Effect.runSync(mounted.controller.refreshHoverFx);
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	mounted.flushFrame();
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
	Effect.runSync(mounted.controller.setInteractionBlockedFx(true));
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: null,
		}),
	);
	Effect.runSync(mounted.controller.setInteractionBlockedFx(false));
	Effect.runSync(mounted.controller.refreshHoverFx);
	expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
		expect.objectContaining({
			type: ItemHoverEvent,
			detail: "action",
		}),
	);
	mounted.actorEvents.emit("pointerleave", pointer(10, 20));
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
	mounted.keyboardTarget.emit(ctrl);
	mounted.actorEvents.emit("pointerenter", pointer(10, 20));
	expect(mounted.dispatchCanvasEvent).toHaveBeenCalledTimes(retiredCalls);
});
