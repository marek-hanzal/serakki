import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	flushMicrotasks,
	item,
	mountController,
	movementHoldTestState,
	pointer,
} from "./MainDragController.test/fixture";

describe("main drag movement hold wiring", () => {
	it.each([
		"cancel",
		"close",
	] as const)("acquires only after actual drag admission and releases on %s", async (end) => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		expect(movementHoldTestState.acquire).not.toHaveBeenCalled();
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(movementHoldTestState.acquire).toHaveBeenCalledExactlyOnceWith(item);
		if (end === "cancel") mounted.stage.emit("pointercancel", pointer(30, 20));
		else Effect.runSync(mounted.controller.closeFx);
		await flushMicrotasks();
		expect(movementHoldTestState.release).toHaveBeenCalledExactlyOnceWith(item.id);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		Effect.runSync(mounted.controller.closeFx);
	});

	it("submits the canonical merge replacement revision with the exact hold", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		// Canonical replacement can arrive before the actor's artwork catches up.
		mounted.canonicalItems.set(item.id, {
			...item,
			itemUid: "result",
			revision: "revision:result",
		});
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		expect(mounted.onDrop).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				sourceItemId: item.id,
				sourceRevision: "revision:result",
				sourceLocation: item.location,
				movementHoldId: "movement-hold:test",
			}),
		);
		expect(movementHoldTestState.release).toHaveBeenCalledExactlyOnceWith(item.id);
		Effect.runSync(mounted.controller.closeFx);
	});
});
