import { Cause, Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";

import { flushMicrotasks, mountController, pointer } from "./MainDragController.test/fixture";
import { createDragMovementHoldFx } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";

const { createDragMovementHoldFx: createRealHoldFx } = await vi.importActual<
	typeof import("~/tile-interaction/fx/createDragMovementHoldFx")
>("~/tile-interaction/fx/createDragMovementHoldFx");

it.each([
	"held",
	"released",
	"closed",
] as const)(
	"reports an acquisition failure once while the gesture is %s and cleanup joins it",
	async (phase) => {
		vi.mocked(createDragMovementHoldFx).mockImplementationOnce(createRealHoldFx);
		const gate = Effect.runSync(Deferred.make<void>());
		const defect = new Error("Engine hold failed");
		const cause = Cause.combine(Cause.interrupt(12), Cause.die(defect));
		const mounted = mountController({
			gameRunFx: () => Deferred.await(gate).pipe(Effect.andThen(Effect.failCause(cause))),
		});

		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		if (phase === "released") mounted.stage.emit("pointerup", pointer(45, 20));
		const closing =
			phase === "closed" ? Effect.runPromise(mounted.controller.closeFx) : undefined;
		const successor = phase === "closed" ? mountController() : undefined;
		if (successor !== undefined) {
			successor.actorEvents.emit("pointerdown", pointer(10, 20));
			successor.stage.emit("globalpointermove", pointer(30, 20));
			successor.flushFrame();
		}
		Effect.runSync(Deferred.succeed(gate, undefined));
		await closing;
		await flushMicrotasks();

		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-runtime",
			expect.anything(),
		);
		const reported = mounted.reportCriticalFailureFn.mock.calls[0]?.[1];
		if (!Cause.isCause(reported)) throw new Error("Expected the native hold Cause");
		expect(reported.reasons.map((reason) => reason._tag)).toEqual([
			"Interrupt",
			"Die",
		]);
		expect(reported.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(reported.reasons.find(Cause.isInterruptReason)?.fiberId).toBe(12);
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		await Effect.runPromise(mounted.controller.closeFx);
		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledOnce();
		if (successor !== undefined) {
			expect(successor.actor.dragging).toBe(true);
			expect(successor.reportCriticalFailureFn).not.toHaveBeenCalled();
			successor.stage.emit("pointerup", pointer(45, 20));
			await flushMicrotasks();
			expect(successor.onDrop).toHaveBeenCalledOnce();
			await Effect.runPromise(successor.controller.closeFx);
		}
	},
);

it.each([
	"cancel",
	"close",
] as const)(
	"does not restart a drag retired by immediate acquisition fail-stop (%s)",
	async (retirement) => {
		const released = vi.fn();
		vi.mocked(createDragMovementHoldFx).mockImplementationOnce((props) =>
			createRealHoldFx({
				...props,
				onReleasedFn: () => {
					released();
					props.onReleasedFn();
				},
			}),
		);
		const mounted = mountController({
			gameRunFx: () => Effect.die(new Error("Immediate hold failure")),
		});
		let closing: Promise<void> | undefined;
		mounted.reportCriticalFailureFn.mockImplementationOnce(() => {
			if (retirement === "close") closing = Effect.runPromise(mounted.controller.closeFx);
			else Effect.runSync(mounted.controller.cancelInteractionFx);
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		await closing;
		await flushMicrotasks();
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.beginOriginGhost).not.toHaveBeenCalled();
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(released).toHaveBeenCalledOnce();
		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledOnce();
		await Effect.runPromise(mounted.controller.closeFx);
		expect(released).toHaveBeenCalledOnce();
	},
);

it.each([
	"retired",
	"defect",
] as const)(
	"does not begin drag presentation after synchronous unavailable acquisition (%s)",
	async (kind) => {
		vi.mocked(createDragMovementHoldFx).mockImplementationOnce(createRealHoldFx);
		const mounted = mountController({
			gameRunFx: () =>
				kind === "defect"
					? Effect.die(new Error("Immediate acquisition defect"))
					: Effect.fail(
							new GameSessionNotRunningError({
								message: "Disposed",
								state: "disposed",
							}),
						),
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		await flushMicrotasks();
		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.beginOriginGhost).not.toHaveBeenCalled();
		expect(mounted.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledTimes(kind === "defect" ? 1 : 0);
		await Effect.runPromise(mounted.controller.closeFx);
	},
);
