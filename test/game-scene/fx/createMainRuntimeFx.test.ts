// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	closeControl,
	createFx,
	frames,
	state,
	transition,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";

beforeEach(() => {
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	vi.clearAllMocks();
	state.closed = [];
	state.identities = [];
	state.failAt = "";
	closeControl.barrierFx = Effect.void;
	vi.stubGlobal(
		"MutationObserver",
		class {
			constructor(callbackFn: () => void) {
				state.appearanceFn = callbackFn;
			}
			observe() {}
			disconnect() {
				state.closed.push("appearance");
			}
		},
	);
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const teardownOrder = [
	"transitions",
	"appearance",
	"resize",
	"transition-presenter",
	"reconciler",
	"camera",
	"drag",
	"presentation",
	"submission",
	"drop-presentation",
	"grab",
	"ghosts",
	"animator",
	"actors",
	"surface",
	"feedback",
	"driver",
	"application",
];

describe("main scene ownership", () => {
	it("joins interrupted and concurrent close callers before destroying the application, while route textures survive", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				const closer = yield* Effect.forkChild(runtime.closeFx);
				yield* Deferred.await(entered);
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(closer));
				const joined = yield* Effect.forkChild(runtime.closeFx);
				yield* Effect.yieldNow;
				expect(state.closed).toEqual(teardownOrder.slice(0, 4));
				expect(closer.pollUnsafe()).toBeUndefined();
				expect(joined.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(joined);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
				yield* runtime.closeFx;
				expect(state.closed).toEqual(teardownOrder);
			}),
		);
	});
	it("rolls back admitted actors and animator even when surface acquisition fails, retaining the acquisition cause", async () => {
		state.failAt = "surface";
		const result = await Effect.runPromiseExit(createFx());
		expect(Exit.isFailure(result)).toBe(true);
		expect(state.closed).toEqual([
			"feedback",
			"animator",
			"driver",
			"actors",
			"application",
		]);
		if (Exit.isFailure(result))
			expect(result.cause.reasons[0]).toMatchObject({
				error: state.failure,
			});
	});
	it("keeps actors before parent layers on later initialization failure and suppresses late native callbacks", async () => {
		state.failAt = "reconciler";
		await Effect.runPromiseExit(createFx());
		expect(state.closed).toEqual(teardownOrder.slice(5));
		state.failAt = "";
		state.closed = [];
		const runtime = await Effect.runPromise(createFx());
		expect(state.identities[0]).toBe(frames);
		const identities = state.identities.slice(-4);
		for (const [index, name] of [
			"actors",
			"animator",
			"surface",
			"presentation",
		].entries()) {
			expect(identities[index]).toBe(state.owners.get(name));
		}
		await Effect.runPromise(runtime.closeFx);
		vi.clearAllMocks();
		state.resizeFn();
		state.appearanceFn();
		state.transitionFn(transition);
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.refreshVisuals).not.toHaveBeenCalled();
		expect(state.present).not.toHaveBeenCalled();
	});
	it("cancels a pending capture frame and rejects a frame delivered after scene closure", async () => {
		const runtime = await Effect.runPromise(createFx());
		const capture = Effect.runFork(runtime.capturePngFx);
		await Effect.runPromise(Fiber.interrupt(capture));
		expect(state.cancelCapture).toHaveBeenCalledOnce();
		const pending = Effect.runFork(runtime.capturePngFx);
		await Effect.runPromise(runtime.closeFx);
		state.afterRenderFn();
		const result = await Effect.runPromise(Fiber.await(pending));
		expect(Exit.isFailure(result)).toBe(true);
	});
});
