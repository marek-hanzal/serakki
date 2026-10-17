// @vitest-environment jsdom
import { Effect, Exit, Fiber } from "effect";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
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
	it("does not copy the native update's flushed Board until its transition releases settlement", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem("cold-native-board", 0));
		actor.currentVisual.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		state.boardSettled = false;
		const runtime = await Effect.runPromise(createFx());
		const capture = Effect.runFork(runtime.capturePngFx);
		const rendered = state.renderBoardFn();
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: actor.currentVisual,
			}),
		);
		await rendered;
		expect(state.captureExtract).not.toHaveBeenCalled();
		expect(capture.pollUnsafe()).toBeUndefined();
		expect(scheduled.callbacks).toHaveLength(1);
		state.boardSettled = true;
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(capture))).toBe("data:image/png;base64,captured");
		expect(state.captureExtract).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("records the exact captured frame without allowing a diagnostic failure to reject capture", async () => {
		const scheduled = useCaptureFramesFn();
		const diagnostics = vi.fn(() => {
			throw new Error("diagnostics unavailable");
		});
		const runtime = await Effect.runPromise(createFx(diagnostics));
		const actor = createDragActor(createItem("visible", 0));
		state.actors.set(actor.item.id, actor);
		actor.currentVisual.textureState = "ready";
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(pending))).toBe("data:image/png;base64,captured");
		expect(state.captureRender).not.toHaveBeenCalled();
		expect(diagnostics).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "board-screenshot-frame",
				data: expect.objectContaining({
					actors: [
						expect.objectContaining({
							itemId: actor.item.id,
							textureState: "ready",
						}),
					],
				}),
			}),
		);
		await Effect.runPromise(runtime.closeFx);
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
	it("rejects a late encoded pixel copy after scene close", async () => {
		const scheduled = useCaptureFramesFn();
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
		expect(scheduled.failureFn).not.toHaveBeenCalled();
	});
	it("rejects a failed canvas copy without poisoning the frame loop", async () => {
		const scheduled = useCaptureFramesFn();
		const cause = new Error("native canvas copy failed");
		state.captureExtract.mockImplementationOnce(() => {
			throw cause;
		});
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		const result = await Effect.runPromise(Fiber.await(pending));
		if (!Exit.isFailure(result)) throw new Error("A failed canvas copy succeeded.");
		expect(result.cause.reasons[0]).toMatchObject({
			error: {
				message: "The Board canvas could not be captured.",
				cause,
			},
		});
		expect(scheduled.failureFn).not.toHaveBeenCalled();
		const retry = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(retry))).toBe("data:image/png;base64,captured");
		await Effect.runPromise(runtime.closeFx);
	});
	it("waits through loading replacement, merge feedback, Board barrier and units color before copying", async () => {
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
		actor.hoverLayer.scale.set(1.08);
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
