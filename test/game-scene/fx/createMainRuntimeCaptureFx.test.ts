// @vitest-environment jsdom
import { Effect, Exit, Fiber } from "effect";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { RenderTexture } from "pixi.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	captureControl,
	createFx,
	resetSceneMocksFn,
	state,
	useCaptureFramesFn,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("settled Board capture", () => {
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
		state.presentationSettled = false;
		const interrupted = Effect.runFork(runtime.capturePngFx);
		const sibling = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		await Effect.runPromise(Fiber.interrupt(interrupted));
		state.presentationSettled = true;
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
	it("waits through loading replacement, merge feedback, Board barrier and units color before extracting", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem("merge-target", 0));
		const replacement = createDragActor(createItem("new-artwork", 0)).currentVisual;
		replacement.textureState = "loading";
		actor.pendingVisual = replacement;
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		replacement.textureState = "ready";
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		actor.currentVisual = replacement;
		actor.pendingVisual = null;
		state.presentationSettled = false;
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		state.presentationSettled = true;
		state.boardSettled = false;
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		state.boardSettled = true;
		state.colorActive = true;
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		state.colorActive = false;
		actor.hovered = true;
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(pending))).toBe("data:image/png;base64,captured");
		expect(state.captureExtract).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("rejects failed artwork without extracting the previous face or poisoning later captures", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem("failed-artwork", 0));
		actor.currentVisual.textureState = "failed";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A failed artwork capture succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				cause: {
					message: "The Board artwork is unavailable.",
				},
			},
		});
		expect(state.captureExtract).not.toHaveBeenCalled();
		expect(scheduled.failureFn).not.toHaveBeenCalled();
		actor.currentVisual.textureState = "ready";
		const retry = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(retry))).toBe("data:image/png;base64,captured");
		await Effect.runPromise(runtime.closeFx);
	});
	it("rejects a failed scene even after its failed replacement was retired and the old face is ready", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem("old-ready-face", 0));
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		const failure = new GameSessionFatalError({
			source: "presentation",
			cause: new Error("replacement texture failed"),
		});
		captureControl.fatalError = failure;
		scheduled.runNextFn();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A failed scene capture succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				cause: {
					message: "The Board scene failed before capture.",
					cause: failure,
				},
			},
		});
		expect(state.captureExtract).not.toHaveBeenCalled();
		expect(scheduled.failureFn).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.closeFx);
	});
});
