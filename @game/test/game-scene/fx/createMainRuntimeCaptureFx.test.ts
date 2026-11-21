// @vitest-environment jsdom
import { Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createFx,
	resetSceneMocksFn,
	state,
	useCaptureFramesFn,
	preparationControl,
	transition,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";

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
});
