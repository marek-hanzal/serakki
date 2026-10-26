// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect } from "effect";
import {
	flushMicrotasks,
	item,
	keyboard,
	mountController,
	movementHoldTestState,
	pointer,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: shortcuts", () => {
	it("retires a released shortcut before its queued callback runs when the scene closes", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", {
			...pointer(10, 20),
			shiftKey: true,
		});
		mounted.stage.emit("pointerup", pointer(10, 20));
		Effect.runSync(mounted.controller.closeFx);
		await flushMicrotasks();
		expect(mounted.onActivate).not.toHaveBeenCalled();
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
	});

	it("removes held items with Backspace and Delete without claiming camera or text-editing keys", async () => {
		const mounted = mountController({
			cheatsEnabled: true,
		});

		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.canonicalItems.set(item.id, {
			...item,
			revision: "revision:current",
		});
		for (const key of [
			"d",
			"D",
		]) {
			const event = keyboard(key);
			mounted.keyboardTarget.emit(event);
			expect(event.preventDefault).not.toHaveBeenCalled();
			expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
		}
		for (const modifier of [
			"altKey",
			"ctrlKey",
			"metaKey",
		] as const) {
			const event = {
				...keyboard("Delete"),
				[modifier]: true,
			};
			mounted.keyboardTarget.emit(event);
			expect(event.preventDefault).not.toHaveBeenCalled();
		}
		mounted.keyboardTarget.emit({
			...keyboard("Delete"),
			repeat: true,
		});
		const editor = document.createElement("div");
		editor.setAttribute("contenteditable", "true");
		const editorChild = document.createElement("span");
		editor.append(editorChild);
		for (const target of [
			document.createElement("input"),
			document.createElement("textarea"),
			document.createElement("select"),
			editorChild,
		]) {
			const event = {
				...keyboard("Delete"),
				target,
			};
			mounted.keyboardTarget.emit(event);
			expect(event.preventDefault).not.toHaveBeenCalled();
			expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
		}
		expect(mounted.removeDraggedItem).not.toHaveBeenCalled();
		expect(mounted.actor.dragging).toBe(true);
		const keyEvent = keyboard("Backspace");
		mounted.keyboardTarget.emit(keyEvent);
		mounted.keyboardTarget.emit(keyboard("Backspace"));
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		expect(mounted.releasePointerCapture).toHaveBeenCalledWith(1);
		expect(mounted.removeDraggedItem).toHaveBeenCalledExactlyOnceWith({
			itemId: item.id,
			revision: "revision:current",
		});
		expect(movementHoldTestState.release).toHaveBeenCalledExactlyOnceWith(item.id);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.actor.dragging).toBe(false);
		expect(keyEvent.preventDefault).toHaveBeenCalledOnce();
		expect(keyEvent.stopImmediatePropagation).toHaveBeenCalledOnce();
		mounted.canonicalItems.set(item.id, {
			...item,
			revision: "revision:next-drag",
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(35, 20));
		mounted.flushFrame();
		mounted.keyboardTarget.emit(keyboard("Delete"));
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		expect(mounted.removeDraggedItem.mock.calls).toEqual([
			[
				{
					itemId: item.id,
					revision: "revision:current",
				},
			],
			[
				{
					itemId: item.id,
					revision: "revision:next-drag",
				},
			],
		]);
		expect(movementHoldTestState.release).toHaveBeenCalledTimes(2);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.actor.dragging).toBe(false);
		Effect.runSync(mounted.controller.closeFx);
	});

	it("treats an interrupted Cheat removal as cancellation after releasing the gesture", async () => {
		const mounted = mountController({
			cheatsEnabled: true,
			removeResultFx: Effect.interrupt,
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.keyboardTarget.emit(keyboard("Delete"));
		await flushMicrotasks();

		expect(mounted.removeDraggedItem).toHaveBeenCalledOnce();
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(mounted.controller.closeFx);
	});

	it("keeps a rejected removal recoverable while ending the drag and releasing its hold", async () => {
		const mounted = mountController({
			cheatsEnabled: true,
			removeResultFx: Effect.fail(new Error("Item has active work")),
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.keyboardTarget.emit(keyboard("Delete"));
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();

		expect(mounted.actor.dragging).toBe(false);
		expect(movementHoldTestState.release).toHaveBeenCalledExactlyOnceWith(item.id);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(mounted.controller.closeFx);
	});

	it.each([
		"rejection-and-defect",
	] as const)("reports the exact %s Cause of a live Cheat removal", async (kind) => {
		const failure = new Error("Cheat removal failed");
		const rejection = new Error("Item has active work");
		const defect = Cause.die(failure);
		const cause = {
			defect,
			mixed: Cause.combine(Cause.interrupt(12), defect),
			"rejection-and-defect": Cause.combine(Cause.fail(rejection), defect),
		}[kind];
		const mounted = mountController({
			cheatsEnabled: true,
			removeResultFx: Effect.failCause(cause),
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.keyboardTarget.emit(keyboard("Delete"));
		await flushMicrotasks();

		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-presentation",
			expect.anything(),
		);
		const reported = mounted.reportCriticalFailureFn.mock.calls[0]?.[1];
		if (!Cause.isCause(reported)) throw new Error("Expected the native Effect Cause");
		// Effect.fn adds stack annotations; retain every original reason and defect identity.
		expect(reported.reasons.map((reason) => reason._tag)).toEqual(
			cause.reasons.map((reason) => reason._tag),
		);
		expect(reported.reasons.find(Cause.isDieReason)?.defect).toBe(failure);
		expect(reported.reasons.find(Cause.isFailReason)?.error).toBe(
			kind === "rejection-and-defect" ? rejection : undefined,
		);
		Effect.runSync(mounted.controller.closeFx);
	});

	it("settles an accepted removal and joins its hold during close without reporting a late failure into a successor", async () => {
		const removalGate = Effect.runSync(Deferred.make<void>());
		const releaseGate = Effect.runSync(Deferred.make<void>());
		const removed = vi.fn();
		const released = vi.fn();
		const old = mountController({
			cheatsEnabled: true,
			removeResultFx: Deferred.await(removalGate).pipe(
				Effect.andThen(Effect.die(new Error("Old Game removal failed"))),
				Effect.ensuring(Effect.sync(removed)),
			),
		});
		movementHoldTestState.releaseEffects.set(
			item.id,
			Deferred.await(releaseGate).pipe(Effect.andThen(Effect.sync(released))),
		);
		old.actorEvents.emit("pointerdown", pointer(10, 20));
		old.stage.emit("globalpointermove", pointer(30, 20));
		old.flushFrame();
		old.keyboardTarget.emit(keyboard("Delete"));
		await flushMicrotasks();
		expect(old.removeDraggedItem).toHaveBeenCalledOnce();
		expect(movementHoldTestState.release).toHaveBeenCalledExactlyOnceWith(item.id);

		let closed = false;
		const closing = Effect.runPromise(old.controller.closeFx).then(() => {
			closed = true;
		});
		await flushMicrotasks();
		expect(closed).toBe(false);
		const next = mountController({
			cheatsEnabled: true,
		});
		old.keyboardTarget.emit(keyboard("Delete"));
		old.stage.emit("pointerup", pointer(45, 20));
		Effect.runSync(Deferred.succeed(removalGate, undefined));
		await flushMicrotasks();
		expect(removed).toHaveBeenCalledOnce();
		expect(old.reportCriticalFailureFn).not.toHaveBeenCalled();
		expect(next.reportCriticalFailureFn).not.toHaveBeenCalled();
		expect(next.removeDraggedItem).not.toHaveBeenCalled();
		expect(old.onDrop).not.toHaveBeenCalled();
		expect(released).not.toHaveBeenCalled();

		Effect.runSync(Deferred.succeed(releaseGate, undefined));
		await closing;
		expect(released).toHaveBeenCalledOnce();
		next.canonicalItems.set(item.id, {
			...item,
			revision: "revision:successor",
		});
		next.actorEvents.emit("pointerdown", pointer(10, 20));
		next.stage.emit("globalpointermove", pointer(30, 20));
		next.flushFrame();
		next.keyboardTarget.emit(keyboard("Delete"));
		await flushMicrotasks();
		expect(next.removeDraggedItem).toHaveBeenCalledExactlyOnceWith({
			itemId: item.id,
			revision: "revision:successor",
		});
		expect(next.reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(next.controller.closeFx);
		expect(released).toHaveBeenCalledOnce();
	});
});
