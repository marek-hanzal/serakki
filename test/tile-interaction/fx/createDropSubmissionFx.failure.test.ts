import { Cause, Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { match } from "ts-pattern";

import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import {
	createItem,
	flushMicrotasks,
	mountController,
	pointer,
} from "./MainDragController.test/fixture";

const submitFx = (
	mounted: ReturnType<typeof mountController>,
	releaseFx = Effect.void,
	actor = mounted.actor,
) =>
	mounted.dropSubmission.submitFx({
		actor,
		commandTarget: {
			kind: "unsupported",
		},
		movementHold: {
			readyFx: Effect.succeed({
				itemId: actor.item.id,
				holdId: `hold:${actor.item.id}`,
			}),
			releaseFx,
		},
		onReturnSettledFn: mounted.settleOriginGhost,
		sourceItem: actor.item,
	});

const expectCauseFn = (actual: unknown, expected: Cause.Cause<unknown>) => {
	if (!Cause.isCause(actual)) throw new Error("Expected native command Cause");
	expect(actual.reasons).toHaveLength(expected.reasons.length);
	for (const [index, reason] of expected.reasons.entries()) {
		const reported = actual.reasons[index];
		expect(reported?._tag).toBe(reason._tag);
		if (Cause.isDieReason(reason) && Cause.isDieReason(reported))
			expect(reported.defect).toBe(reason.defect);
		if (Cause.isFailReason(reason) && Cause.isFailReason(reported))
			expect(reported.error).toBe(reason.error);
		if (Cause.isInterruptReason(reason) && Cause.isInterruptReason(reported))
			expect(reported.fiberId).toBe(reason.fiberId);
	}
};

it.each([
	"replaced",
] as const)(
	"settles an accepted drop and reports its exact Cause to the captured %s Game",
	async (phase) => {
		const gate = Effect.runSync(Deferred.make<void>());
		const cause = Cause.combine(
			Cause.interrupt(12),
			Cause.die(new Error("Accepted drop failed")),
		);
		const settled = vi.fn();
		const released = vi.fn();
		const mounted = mountController({
			dropResultFx: () =>
				Deferred.await(gate).pipe(
					Effect.andThen(Effect.failCause(cause)),
					Effect.ensuring(Effect.sync(settled)),
				),
		});
		Effect.runSync(submitFx(mounted, Effect.sync(released)));
		expect(Effect.runSync(mounted.dropSubmission.isPendingActorFx(mounted.actor.item.id))).toBe(
			true,
		);
		if (phase === "replaced") {
			Effect.runSync(mounted.dropSubmission.closeFx);
			await Effect.runPromise(mounted.controller.closeFx);
		}
		const successor = phase === "replaced" ? mountController() : undefined;
		if (successor !== undefined) {
			successor.actorEvents.emit("pointerdown", pointer(10, 20));
			successor.stage.emit("globalpointermove", pointer(30, 20));
			successor.flushFrame();
		}
		const writes = mounted.presentationWrites.length;
		const ghostSettlements = mounted.settleOriginGhost.mock.calls.length;
		expect(settled).not.toHaveBeenCalled();
		expect(released).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(gate, undefined));
		await flushMicrotasks();
		expect(settled).toHaveBeenCalledOnce();
		expect(released).toHaveBeenCalledOnce();
		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-runtime",
			expect.anything(),
		);
		expectCauseFn(mounted.reportCriticalFailureFn.mock.calls[0]?.[1], cause);
		expect(mounted.onRejectedDrop).not.toHaveBeenCalled();
		expect(mounted.onSettledDrop).not.toHaveBeenCalled();
		if (successor !== undefined) {
			expect(mounted.settleOriginGhost).toHaveBeenCalledTimes(ghostSettlements);
			expect(mounted.presentationWrites).toHaveLength(writes);
			expect(successor.actor.dragging).toBe(true);
			expect(successor.reportCriticalFailureFn).not.toHaveBeenCalled();
			successor.stage.emit("pointerup", pointer(45, 20));
			await flushMicrotasks();
			expect(successor.onDrop).toHaveBeenCalledOnce();
			await Effect.runPromise(successor.controller.closeFx);
		} else {
			expect(
				Effect.runSync(mounted.dropSubmission.isPendingActorFx(mounted.actor.item.id)),
			).toBe(false);
			await Effect.runPromise(mounted.controller.closeFx);
		}
	},
);

it.each([
	"retired",
	"mixed",
] as const)("treats only exact benign command causes as recoverable (%s)", async (kind) => {
	const retired = new GameSessionNotRunningError({
		message: "Disposed",
		state: "disposed",
	});
	const cause = match(kind)
		.with("retired", () => Cause.fail(retired))
		.with("mixed", () =>
			Cause.combine(Cause.fail(retired), Cause.die(new Error("Additional defect"))),
		)
		.exhaustive();
	const mounted = mountController({
		dropResultFx: () => Effect.failCause(cause),
	});
	const released = vi.fn();
	Effect.runSync(submitFx(mounted, Effect.sync(released)));
	await flushMicrotasks();
	expect(released).toHaveBeenCalledOnce();
	expect(Effect.runSync(mounted.dropSubmission.isPendingActorFx(mounted.actor.item.id))).toBe(
		false,
	);
	expect(mounted.reportCriticalFailureFn).toHaveBeenCalledTimes(kind === "mixed" ? 1 : 0);
	if (kind === "mixed") expectCauseFn(mounted.reportCriticalFailureFn.mock.calls[0]?.[1], cause);
	await Effect.runPromise(mounted.controller.closeFx);
});

it.each([
	"presentation",
	"release",
] as const)("reports the command Cause before an independent %s failure", async (kind) => {
	const commandCause = Cause.die(new Error("Command defect"));
	const cleanupCause = Cause.die(new Error("Hold cleanup defect"));
	const presentationError = new Error("Animation failed");
	const mounted = mountController({
		dropResultFx: () => Effect.failCause(commandCause),
	});
	if (kind === "presentation")
		mounted.animateActor.mockImplementationOnce(() => {
			throw presentationError;
		});
	const released = vi.fn();
	Effect.runSync(
		submitFx(
			mounted,
			Effect.sync(released).pipe(
				Effect.andThen(kind === "release" ? Effect.failCause(cleanupCause) : Effect.void),
			),
		),
	);
	await flushMicrotasks();
	expect(released).toHaveBeenCalledOnce();
	expect(mounted.reportCriticalFailureFn).toHaveBeenCalledTimes(2);
	expectCauseFn(mounted.reportCriticalFailureFn.mock.calls[0]?.[1], commandCause);
	if (kind === "release") {
		expect(mounted.reportCriticalFailureFn.mock.calls.map(([source]) => source)).toEqual([
			"game-runtime",
			"game-runtime",
		]);
		expectCauseFn(mounted.reportCriticalFailureFn.mock.calls[1]?.[1], cleanupCause);
	} else {
		expect(mounted.reportCriticalFailureFn.mock.calls[1]).toEqual([
			"game-presentation",
			presentationError,
		]);
	}
	await Effect.runPromise(mounted.controller.closeFx);
});

it("does not continue presentation when immediate command fail-stop closes the scene", async () => {
	const mounted = mountController({
		dropResultFx: () => Effect.die(new Error("Immediate failure")),
	});
	mounted.reportCriticalFailureFn.mockImplementationOnce(() =>
		Effect.runSync(mounted.dropSubmission.closeFx),
	);
	Effect.runSync(submitFx(mounted));
	const writes = mounted.presentationWrites.length;
	await flushMicrotasks();
	expect(mounted.reportCriticalFailureFn).toHaveBeenCalledOnce();
	expect(mounted.animations).toHaveLength(0);
	expect(mounted.presentationWrites).toHaveLength(writes);
	expect(mounted.settleOriginGhost).not.toHaveBeenCalled();
	await Effect.runPromise(mounted.controller.closeFx);
});

it("keeps overlapping drops isolated when the later command settles before the earlier failure", async () => {
	const firstGate = Effect.runSync(Deferred.make<void>());
	const secondGate = Effect.runSync(Deferred.make<void>());
	const cause = Cause.die(new Error("First drop failed late"));
	const secondItem = createItem("runtime:second", 2);
	const mounted = mountController({
		targetItems: [
			secondItem,
		],
		dropResultFx: (command) =>
			command.sourceItemId === secondItem.id
				? Deferred.await(secondGate).pipe(
						Effect.as({
							kind: "reject",
							itemId: secondItem.id,
							reason: "unsupported-target",
						}),
					)
				: Deferred.await(firstGate).pipe(Effect.andThen(Effect.failCause(cause))),
	});
	const secondActor = mounted.actors.get(secondItem.id);
	if (secondActor === undefined) throw new Error("Missing second actor");
	Effect.runSync(submitFx(mounted));
	Effect.runSync(submitFx(mounted, Effect.void, secondActor));
	expect(mounted.onPendingDropChange.mock.calls).toEqual([
		[
			true,
		],
	]);
	Effect.runSync(Deferred.succeed(secondGate, undefined));
	await flushMicrotasks();
	expect(Effect.runSync(mounted.dropSubmission.isPendingActorFx(secondItem.id))).toBe(false);
	expect(Effect.runSync(mounted.dropSubmission.isPendingActorFx(mounted.actor.item.id))).toBe(
		true,
	);
	expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();
	expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
	expect(mounted.onPendingDropChange.mock.calls).toEqual([
		[
			true,
		],
	]);
	Effect.runSync(Deferred.succeed(firstGate, undefined));
	await flushMicrotasks();
	expect(Effect.runSync(mounted.dropSubmission.isPendingActorFx(mounted.actor.item.id))).toBe(
		false,
	);
	expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();
	expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
	expect(mounted.reportCriticalFailureFn).toHaveBeenCalledOnce();
	expect(mounted.onPendingDropChange.mock.calls).toEqual([
		[
			true,
		],
		[
			false,
		],
	]);
	expectCauseFn(mounted.reportCriticalFailureFn.mock.calls[0]?.[1], cause);
	await Effect.runPromise(mounted.controller.closeFx);
});
