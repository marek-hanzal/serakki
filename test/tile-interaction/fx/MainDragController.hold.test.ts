import { Cause, Deferred, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import {
	flushMicrotasks,
	createItem,
	FakeEmitter,
	item,
	mountController,
	movementHoldTestState,
	pointer,
} from "./MainDragController.test/fixture";

describe("main drag movement hold wiring", () => {
	it("joins concurrent close through failed hold settlement and still retires all listeners and holds", async () => {
		const secondItem = createItem("runtime:second", 1);
		const mounted = mountController({
			targetItems: [
				secondItem,
			],
		});
		const secondActor = mounted.actors.get(secondItem.id)!;
		Effect.runSync(mounted.controller.attachActorFx(secondActor));
		const releaseGate = Effect.runSync(Deferred.make<void>());
		const holdFailure = new Error("native movement hold release failed");
		const releaseCause = Cause.combine(Cause.interrupt(12), Cause.die(holdFailure));
		movementHoldTestState.releaseEffects.set(
			item.id,
			Deferred.await(releaseGate).pipe(Effect.andThen(Effect.failCause(releaseCause))),
		);
		let settleDrop:
			| ((result: {
					readonly kind: "reject";
					readonly itemId: string;
					readonly reason: "invalid-source";
			  }) => void)
			| undefined;
		mounted.onDrop.mockReturnValueOnce(
			new Promise((resolve) => {
				settleDrop = resolve;
			}),
		);
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		new FakeEmitter(secondActor.container).emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		const feedbackFailure = new Error("native drop feedback cleanup failed");
		mounted.dropFeedback.mockImplementationOnce(() => {
			throw feedbackFailure;
		});
		let firstSettled = false;
		let secondSettled = false;
		const firstClose = Effect.runPromiseExit(mounted.controller.closeFx).then((exit) => {
			firstSettled = true;
			return exit;
		});
		const secondClose = Effect.runPromiseExit(mounted.controller.closeFx).then((exit) => {
			secondSettled = true;
			return exit;
		});
		await flushMicrotasks();
		expect(firstSettled).toBe(false);
		expect(secondSettled).toBe(false);
		expect(mounted.stage.container.listenerCount("globalpointermove")).toBe(0);
		expect(secondActor.container.listenerCount("pointerdown")).toBe(0);
		expect(mounted.settleOriginGhost).toHaveBeenCalledWith(secondActor);
		Effect.runSync(Deferred.succeed(releaseGate, undefined));
		const [first, second] = await Promise.all([
			firstClose,
			secondClose,
		]);
		expect(Exit.isFailure(first)).toBe(true);
		expect(second).toEqual(first);
		if (Exit.isFailure(first)) {
			expect(
				first.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
			).toEqual([
				feedbackFailure,
				holdFailure,
			]);
			expect(first.cause.reasons.some(Cause.isInterruptReason)).toBe(true);
		}
		expect(Effect.runSyncExit(mounted.controller.closeFx)).toEqual(first);
		expect(movementHoldTestState.release.mock.calls).toEqual([
			[
				item.id,
			],
			[
				secondItem.id,
			],
		]);
		settleDrop?.({
			kind: "reject",
			itemId: item.id,
			reason: "invalid-source",
		});
		await flushMicrotasks();
		expect(movementHoldTestState.release.mock.calls).toEqual([
			[
				item.id,
			],
			[
				secondItem.id,
			],
		]);
		expect(mounted.onDrop).toHaveBeenCalledOnce();
	});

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
