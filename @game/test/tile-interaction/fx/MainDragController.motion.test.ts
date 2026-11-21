import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
	flushMicrotasks,
	mountController,
	pointer,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: motion", () => {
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
});
