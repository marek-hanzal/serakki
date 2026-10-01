// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import { RenderTexture } from "pixi.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	closeControl,
	applicationControl,
	createFx,
	frames,
	state,
	transition,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";
import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";

beforeEach(() => {
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	vi.clearAllMocks();
	state.closed = [];
	state.identities = [];
	state.failAt = "";
	closeControl.barrierFx = Effect.void;
	applicationControl.frames = frames;
	state.captureRender.mockReset();
	state.captureExtract.mockReset().mockResolvedValue("data:image/png;base64,captured");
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

const useCaptureFramesFn = () => {
	let nextId = 0;
	const callbacks = new Map<number, FrameRequestCallback>();
	const failureFn = vi.fn();
	applicationControl.frames = Effect.runSync(
		createDemandFrameLoopFx({
			requestFrameFn: (callbackFn) => {
				const handle = ++nextId;
				callbacks.set(handle, callbackFn);
				return handle;
			},
			cancelFrameFn: (handle) => {
				callbacks.delete(handle);
			},
			renderFn: () => undefined,
			reportCriticalFailureFn: failureFn,
		}),
	);
	return {
		callbacks,
		failureFn,
		runNextFn: () => {
			const entry = callbacks.entries().next().value;
			if (entry === undefined) throw new Error("No frame is queued.");
			callbacks.delete(entry[0]);
			entry[1](0);
		},
	};
};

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
	it("settles a capture discarded by real frame-loop closure without delivering its frame", async () => {
		const scheduled = useCaptureFramesFn();
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		expect(scheduled.callbacks.size).toBe(1);
		await Effect.runPromise(runtime.closeFx);
		expect(scheduled.callbacks.size).toBe(0);
		expect(pending.pollUnsafe()).toBeDefined();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A closed capture succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				message: "The visible Board canvas is unavailable.",
			},
		});
		expect(state.captureExtract).not.toHaveBeenCalled();
	});
	it("interrupts only its exact pending capture while a sibling still captures the rendered frame", async () => {
		const scheduled = useCaptureFramesFn();
		const runtime = await Effect.runPromise(createFx());
		const interrupted = Effect.runFork(runtime.capturePngFx);
		const sibling = Effect.runFork(runtime.capturePngFx);
		await Effect.runPromise(Fiber.interrupt(interrupted));
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(sibling))).toBe("data:image/png;base64,captured");
		expect(state.captureExtract).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("releases the extraction target before encoding settles and rejects a late native result after close", async () => {
		const scheduled = useCaptureFramesFn();
		const destroy = vi.spyOn(RenderTexture.prototype, "destroy");
		let resolveEncodingFn: (value: string) => void = () => undefined;
		state.captureExtract.mockImplementation(
			() =>
				new Promise<string>((resolveFn) => {
					resolveEncodingFn = resolveFn;
				}),
		);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(destroy).toHaveBeenCalledExactlyOnceWith(true);
		expect(pending.pollUnsafe()).toBeUndefined();
		await Effect.runPromise(runtime.closeFx);
		expect(pending.pollUnsafe()).toBeDefined();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A closed capture succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				message: "The visible Board canvas is unavailable.",
			},
		});
		resolveEncodingFn("data:image/png;base64,late");
		await Promise.resolve();
		expect(pending.pollUnsafe()).toBe(result);
		expect(destroy).toHaveBeenCalledExactlyOnceWith(true);
		expect(scheduled.failureFn).not.toHaveBeenCalled();
	});
	it("releases a partial target when native extraction throws without poisoning the frame loop", async () => {
		const scheduled = useCaptureFramesFn();
		const destroy = vi.spyOn(RenderTexture.prototype, "destroy");
		const cause = new Error("native extraction failed");
		state.captureExtract.mockImplementationOnce(() => {
			throw cause;
		});
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A failed extraction succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				message: "The Board canvas could not be captured.",
				cause,
			},
		});
		expect(destroy).toHaveBeenCalledExactlyOnceWith(true);
		expect(scheduled.failureFn).not.toHaveBeenCalled();
		const retry = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(retry))).toBe("data:image/png;base64,captured");
		await Effect.runPromise(runtime.closeFx);
	});
});
