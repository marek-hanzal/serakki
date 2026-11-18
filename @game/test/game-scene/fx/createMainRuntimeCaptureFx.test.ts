// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	applicationControl,
	captureControl,
	closeControl,
	createFx,
	resetSceneMocksFn,
	state,
	useCaptureFramesFn,
	preparationControl,
	transition,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";
const ActorIds = {
	returningDrop: 10040,
	currentlyDragged: 10041,
	coldNativeBoard: 10042,
	interactionTarget: 10043,
	newArtwork: 10044,
	failedArtwork: 10045,
	oldReadyFace: 10046,
};

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("settled Board capture", () => {
	it("confirms only the exact rendered Space after stopped lighting settles and retires cancelled waits", async () => {
		const scheduled = useCaptureFramesFn();
		const runtime = await Effect.runPromise(createFx());
		const target = transition.board.space + 1;
		const pending = Effect.runFork(runtime.waitForSpaceFx(target));
		scheduled.runNextFn();
		expect(pending.pollUnsafe()).toBeUndefined();
		state.lightingSettled = false;
		preparationControl.applyTransitionFn(
			{
				...transition,
				board: {
					...transition.board,
					space: target,
					spaceUid: transition.board.spaceUid + 1,
				},
			},
			"board-arrive",
		);
		scheduled.runNextFn();
		expect(pending.pollUnsafe()).toBeUndefined();
		state.lightingSettled = true;
		scheduled.runNextFn();
		await Effect.runPromise(Fiber.join(pending));
		expect(state.captureExtract).not.toHaveBeenCalled();
		const cancelled = Effect.runFork(runtime.waitForSpaceFx(transition.board.space));
		scheduled.runNextFn();
		expect(cancelled.pollUnsafe()).toBeUndefined();
		await Effect.runPromise(Fiber.interrupt(cancelled));
		// Arrival may retain its own redraw; the cancelled wait must never schedule another.
		if (scheduled.callbacks.size > 0) scheduled.runNextFn();
		expect(scheduled.callbacks.size).toBe(0);
		const retired = Effect.runFork(runtime.waitForSpaceFx(transition.board.space));
		await Effect.runPromise(runtime.closeFx);
		expect(Exit.isFailure(await Effect.runPromise(Fiber.await(retired)))).toBe(true);
		expect(scheduled.callbacks.size).toBe(0);
	});

	it("waits for a released drop and its return pose while allowing active drag feedback", async () => {
		const scheduled = useCaptureFramesFn();
		const returning = createDragActor(createItem(ActorIds.returningDrop, 0));
		const held = createDragActor(createItem(ActorIds.currentlyDragged, 1));
		held.dragging = true;
		state.actors.set(returning.instanceId, returning);
		state.actors.set(held.instanceId, held);
		state.poseActive.add(held);
		state.dropSettled = false;
		const runtime = await Effect.runPromise(createFx());
		const capture = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();

		state.dropSettled = true;
		state.poseActive.add(returning);
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();

		state.poseActive.delete(returning);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(capture))).toBe("data:image/png;base64,captured");
		expect(state.captureExtract).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});

	it("does not copy the native update's flushed Board until its transition releases settlement", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem(ActorIds.coldNativeBoard, 0));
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
	it("isolates a diagnostic failure from successful capture", async () => {
		const scheduled = useCaptureFramesFn();
		const diagnostics = vi.fn(() => {
			throw new Error("diagnostics unavailable");
		});
		const runtime = await Effect.runPromise(createFx(diagnostics));
		const pending = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(pending))).toBe("data:image/png;base64,captured");
		expect(state.captureRender).not.toHaveBeenCalled();
		expect(diagnostics).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("retires captures and cancels drawing before blocked scene cleanup", async () => {
		const scheduled = useCaptureFramesFn();
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Deferred.await(release)),
		);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		const prepareFn = vi.fn();
		const afterRenderFn = vi.fn();
		Effect.runSync(applicationControl.frames.addBeforeRenderListenerFx(prepareFn));
		Effect.runSync(applicationControl.frames.scheduleAfterRenderFx(afterRenderFn));
		expect(scheduled.callbacks.size).toBe(1);
		const staleFrameFn = scheduled.callbacks.values().next().value;
		if (staleFrameFn === undefined) throw new Error("No frame is queued.");
		const closer = Effect.runFork(runtime.closeFx);
		try {
			await Effect.runPromise(Deferred.await(entered));
			expect(closer.pollUnsafe()).toBeUndefined();
			expect(state.closed).not.toContain("application");
			expect(pending.pollUnsafe()).toBeDefined();
			const result = await Effect.runPromise(Fiber.await(pending));
			if (!Exit.isFailure(result)) throw new Error("A closed capture succeeded.");
			expect(result.cause.reasons[0]).toMatchObject({
				error: {
					message: "The visible Board canvas is unavailable.",
				},
			});
			const queuedFrames = scheduled.callbacks.size;
			staleFrameFn(0);
			expect({
				queuedFrames,
				preparations: prepareFn.mock.calls.length,
				renderedFrames: afterRenderFn.mock.calls.length,
			}).toEqual({
				queuedFrames: 0,
				preparations: 0,
				renderedFrames: 0,
			});
			expect(state.captureExtract).not.toHaveBeenCalled();
		} finally {
			Effect.runSync(Deferred.succeed(release, undefined));
			await Effect.runPromise(Fiber.join(closer));
		}
		expect(state.closed).toContain("application");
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
	it("waits through loading replacement, interaction feedback, Board and stopped-clock lighting before copying", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem(ActorIds.interactionTarget, 0));
		const replacement = createDragActor(createItem(ActorIds.newArtwork, 0)).currentVisual;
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
		state.lightingSettled = false;
		scheduled.runNextFn();
		expect(state.captureExtract).not.toHaveBeenCalled();
		state.lightingSettled = true;
		actor.hoverLayer.scale.setScalar(1.08);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(pending))).toBe("data:image/png;base64,captured");
		expect(state.captureExtract).toHaveBeenCalledOnce();

		state.playbackRunning = true;
		state.lightingSettled = false;
		const liveCapture = Effect.runFork(runtime.capturePngFx);
		scheduled.runNextFn();
		expect(await Effect.runPromise(Fiber.join(liveCapture))).toBe(
			"data:image/png;base64,captured",
		);
		await Effect.runPromise(runtime.closeFx);
	});
	it("rejects failed artwork without extracting the previous face or poisoning later captures", async () => {
		const scheduled = useCaptureFramesFn();
		const actor = createDragActor(createItem(ActorIds.failedArtwork, 0));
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
		const actor = createDragActor(createItem(ActorIds.oldReadyFace, 0));
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const pending = Effect.runFork(runtime.capturePngFx);
		const failure: GameWorkerErrorSchema.Type = {
			code: "presentation-failed",
			message: "replacement texture failed",
		};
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
