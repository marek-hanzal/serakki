import { Effect } from "effect";
import { expect, it } from "vitest";
import { flushMicrotasks, mountController, pointer } from "./MainDragController.test/fixture";

it("retires rejected begin presentation without letting its late reply touch a successor gesture", async () => {
	let rejectBegin: (cause: unknown) => void = () => undefined;
	const mounted = mountController({
		beginResult: () =>
			new Promise((_resolve, reject) => {
				rejectBegin = reject;
			}),
	});
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	mounted.flushFrame();
	expect(mounted.actor.dragging).toBe(true);
	Effect.runSync(mounted.controller.closeFx);
	const next = mountController();
	next.actorEvents.emit("pointerdown", pointer(10, 20));
	next.stage.emit("globalpointermove", pointer(30, 20));
	next.flushFrame();
	rejectBegin({
		code: "interaction-retired",
		message: "Retired",
	});
	await flushMicrotasks();
	expect(mounted.actor.dragging).toBe(false);
	expect(next.actor.dragging).toBe(true);
	expect(next.reportCriticalFailureFn).not.toHaveBeenCalled();
	Effect.runSync(next.controller.closeFx);
});

it("cancels a live optimistic gesture when Worker rejects admission", async () => {
	const mounted = mountController({
		beginResult: async () => ({
			accepted: false,
		}),
	});
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	mounted.flushFrame();
	await flushMicrotasks();
	expect(mounted.actor.dragging).toBe(false);
	expect(mounted.onDrop).not.toHaveBeenCalled();
	expect(mounted.requests.at(-1)).toEqual({
		op: "interaction.cancel",
		payload: {
			interactionId: 1,
		},
	});
	Effect.runSync(mounted.controller.closeFx);
});
