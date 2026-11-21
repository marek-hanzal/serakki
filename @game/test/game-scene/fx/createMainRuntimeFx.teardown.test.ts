// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	closeControl,
	createFx,
	state,
	transition,
	resetSceneMocksFn,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const teardownOrder = [
	"submission",
	"transitions",
	"board-view",
	"resize",
	"transition-presenter",
	"reconciler",
	"camera",
	"drag",
	"presentation",
	"drop-presentation",
	"grab",
	"graphics",
	"background",
	"board-ao",
	"lighting",
	"animator",
	"actors",
	"surface",
	"feedback",
	"driver",
	"application",
];

describe("main scene teardown", () => {
	it("joins interrupted and concurrent close callers before destroying the application, while route textures survive", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				state.graphicsListeners.forEach((listenerFn) => listenerFn());
				expect(state.refreshLighting).toHaveBeenCalledOnce();
				const closer = yield* Effect.forkChild(runtime.closeFx);
				yield* Deferred.await(entered);
				const dropAdmissionClosed = state.closed.includes("submission");
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(closer));
				const joined = yield* Effect.forkChild(runtime.closeFx);
				yield* Effect.yieldNow;
				expect(state.closed).toEqual(teardownOrder.slice(0, 5));
				expect(closer.pollUnsafe()).toBeUndefined();
				expect(joined.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(joined);
				expect(dropAdmissionClosed).toBe(true);
				expect(state.closed).toEqual(teardownOrder);
				state.graphicsListeners.forEach((listenerFn) => listenerFn());
				expect(state.refreshLighting).toHaveBeenCalledOnce();
				expect(state.textureClose).not.toHaveBeenCalled();
				yield* runtime.closeFx;
				expect(state.closed).toEqual(teardownOrder);
			}),
		);
	});
	it("shares the exact failed close settlement after attempting every owner in dependency order", async () => {
		const reconcilerDefect = new Error("reconciler close");
		const actorDefect = new Error("actor close");
		const firstCause = Cause.combine(Cause.die(reconcilerDefect), Cause.interrupt(91));
		const secondCause = Cause.die(actorDefect);
		closeControl.failures.set("reconciler", firstCause);
		closeControl.failures.set("actors", secondCause);
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				const first = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Deferred.await(entered);
				const second = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Effect.yieldNow;
				expect(second.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				const firstExit = yield* Fiber.join(first);
				const secondExit = yield* Fiber.join(second);
				const repeatedExit = yield* Effect.exit(runtime.closeFx);
				for (const exit of [
					firstExit,
					secondExit,
					repeatedExit,
				]) {
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit)) {
						expect(exit.cause.reasons).toMatchObject([
							{
								_tag: "Die",
								defect: reconcilerDefect,
							},
							{
								_tag: "Interrupt",
								fiberId: 91,
							},
							{
								_tag: "Die",
								defect: actorDefect,
							},
						]);
						const defects = exit.cause.reasons.filter(Cause.isDieReason);
						expect(defects[0]?.defect).toBe(reconcilerDefect);
						expect(defects[1]?.defect).toBe(actorDefect);
					}
				}
				if (Exit.isFailure(firstExit) && Exit.isFailure(repeatedExit))
					expect(repeatedExit.cause).toBe(firstExit.cause);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
			}),
		);
	});
	it("rolls back all admitted owners without replacing the acquisition cause with a cleanup defect", async () => {
		state.failAt = "surface";
		const cleanupDefect = new Error("actor cleanup");
		const cleanupCause = Cause.die(cleanupDefect);
		closeControl.failures.set("actors", cleanupCause);
		const result = await Effect.runPromiseExit(createFx());
		expect(Exit.isFailure(result)).toBe(true);
		expect(state.closed).toEqual([
			"board-view",
			"feedback",
			"animator",
			"driver",
			"actors",
			"application",
		]);
		if (Exit.isFailure(result)) {
			expect(result.cause.reasons).toMatchObject([
				{
					_tag: "Die",
					defect: state.failure,
				},
				{
					_tag: "Die",
					defect: cleanupDefect,
				},
			]);
			expect(Cause.hasFails(result.cause)).toBe(false);
			const defects = result.cause.reasons.filter(Cause.isDieReason);
			expect(defects[0]?.defect).toBe(state.failure);
			expect(defects[1]?.defect).toBe(cleanupDefect);
		}
	});
	it("keeps actors before parent layers on later initialization failure and suppresses late native callbacks", async () => {
		state.failAt = "reconciler";
		await Effect.runPromiseExit(createFx());
		expect(state.closed).toEqual([
			"submission",
			"transitions",
			"board-view",
			...teardownOrder.slice(6),
		]);
		state.failAt = "";
		state.closed = [];
		const runtime = await Effect.runPromise(createFx());
		await Effect.runPromise(runtime.closeFx);
		vi.clearAllMocks();
		state.resizeFn();
		state.transitionFn(transition);
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.present).not.toHaveBeenCalled();
	});
});
