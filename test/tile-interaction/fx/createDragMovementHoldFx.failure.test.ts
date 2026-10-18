import { Cause, Deferred, Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";

import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { createDragMovementHoldFx } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { item } from "./MainDragController.test/actors";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configFn, locationFn } from "~test/item-interaction/fx/ItemMovementHold.test/fixture";

it.each([
	"defect",
	"retired-and-defect",
] as const)(
	"reports one exact acquisition %s across readiness and concurrent cleanup",
	async (kind) => {
		const defect = new Error("Hold acquisition failed");
		const retired = new GameSessionNotRunningError({
			message: "Disposed",
			state: "disposed",
		});
		const cause =
			kind === "defect"
				? Cause.die(defect)
				: Cause.combine(Cause.fail(retired), Cause.die(defect));
		const gate = Effect.runSync(Deferred.make<void>());
		const reportCriticalFailureFn = vi.fn();
		const onReleasedFn = vi.fn();
		const runFx = vi.fn(() =>
			Deferred.await(gate).pipe(Effect.andThen(Effect.failCause(cause))),
		);
		const hold = Effect.runSync(
			createDragMovementHoldFx({
				game: {
					runFx,
					reportCriticalFailureFn,
				},
				onReleasedFn,
				sourceItem: item,
			}),
		);
		const ready = Effect.runPromise(hold.readyFx);
		const firstCleanup = Effect.runPromise(hold.releaseFx);
		const secondCleanup = Effect.runPromise(hold.releaseFx);
		expect(onReleasedFn).not.toHaveBeenCalled();
		expect(reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(gate, undefined));
		const [result] = await Promise.all([
			ready,
			firstCleanup,
			secondCleanup,
		]);
		expect(result).toBeNull();
		expect(await Effect.runPromise(hold.readyFx)).toBeNull();
		await Effect.runPromise(hold.releaseFx);
		expect(onReleasedFn).toHaveBeenCalledOnce();
		expect(runFx).toHaveBeenCalledOnce();
		expect(reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-runtime",
			expect.anything(),
		);
		const reported = reportCriticalFailureFn.mock.calls[0]?.[1];
		if (!Cause.isCause(reported)) throw new Error("Expected the native acquisition Cause");
		expect(reported.reasons.map((reason) => reason._tag)).toEqual(
			cause.reasons.map((reason) => reason._tag),
		);
		expect(reported.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(reported.reasons.find(Cause.isFailReason)?.error).toBe(
			kind === "defect" ? undefined : retired,
		);
	},
);

it.each([
	"interrupted",
	"retired",
] as const)(
	"keeps %s acquisition unavailable without a critical error or a release command",
	async (kind) => {
		const cause =
			kind === "interrupted"
				? Cause.interrupt(12)
				: Cause.fail(
						new GameSessionNotRunningError({
							message: "Disposed",
							state: "disposed",
						}),
					);
		const reportCriticalFailureFn = vi.fn();
		const onReleasedFn = vi.fn();
		const runFx = vi.fn(() => Effect.failCause(cause));
		const hold = Effect.runSync(
			createDragMovementHoldFx({
				game: {
					runFx,
					reportCriticalFailureFn,
				},
				onReleasedFn,
				sourceItem: item,
			}),
		);
		expect(await Effect.runPromise(hold.readyFx)).toBeNull();
		await Effect.runPromise(hold.releaseFx);
		expect(onReleasedFn).toHaveBeenCalledOnce();
		expect(runFx).toHaveBeenCalledOnce();
		expect(reportCriticalFailureFn).not.toHaveBeenCalled();
	},
);

it.each([
	"retired",
	"retired-and-defect",
] as const)("settles concurrent release once after successful acquisition (%s)", async (kind) => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const session = yield* createGameSessionFx({
					config: prepareGameConfigFn(configFn()),
					startPaused: true,
				});
				yield* Effect.addFinalizer(() => session.disposeWithoutSaveFx.pipe(Effect.orDie));
				const source = yield* session.runFx(
					spawnItemFx({
						id: item.id,
						itemUid: "source",
						location: locationFn(0),
					}),
				);
				const retired = new GameSessionNotRunningError({
					message: "Disposed",
					state: "disposed",
				});
				const defect = new Error("Hold release failed");
				const cause =
					kind === "retired"
						? Cause.fail(retired)
						: Cause.combine(Cause.fail(retired), Cause.die(defect));
				const gate = yield* Deferred.make<void>();
				const reportCriticalFailureFn = vi.fn();
				const onReleasedFn = vi.fn();
				const command = vi.fn();
				const hold = yield* createDragMovementHoldFx({
					game: {
						runFx: (effect) => {
							command();
							return command.mock.calls.length === 1
								? session.runFx(effect)
								: Deferred.await(gate).pipe(
										Effect.andThen(Effect.failCause(cause)),
									);
						},
						reportCriticalFailureFn,
					},
					onReleasedFn,
					sourceItem: {
						...item,
						revision: source.revision,
						location: source.location,
					},
				});
				expect(yield* hold.readyFx).not.toBeNull();
				const first = yield* hold.releaseFx.pipe(Effect.forkChild);
				const second = yield* hold.releaseFx.pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				expect(onReleasedFn).not.toHaveBeenCalled();
				yield* Deferred.succeed(gate, undefined);
				yield* Fiber.join(first);
				yield* Fiber.join(second);
				yield* hold.releaseFx;
				expect(command).toHaveBeenCalledTimes(2);
				expect(onReleasedFn).toHaveBeenCalledOnce();
				if (kind === "retired") {
					expect(reportCriticalFailureFn).not.toHaveBeenCalled();
					return;
				}
				expect(reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
					"game-runtime",
					expect.anything(),
				);
				const reported = reportCriticalFailureFn.mock.calls[0]?.[1];
				if (!Cause.isCause(reported)) throw new Error("Expected the native release Cause");
				expect(reported.reasons.map((reason) => reason._tag)).toEqual([
					"Fail",
					"Die",
				]);
				expect(reported.reasons.find(Cause.isFailReason)?.error).toBe(retired);
				expect(reported.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
			}),
		),
	);
});
