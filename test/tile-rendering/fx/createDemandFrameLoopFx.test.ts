// @vitest-environment jsdom

import { Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";

const createFakeFrames = () => {
	let nextId = 0;
	const callbacks = new Map<number, FrameRequestCallback>();
	return {
		callbacks,
		cancelFrameFn: (handle: number) => {
			callbacks.delete(handle);
		},
		requestFrameFn: (callback: FrameRequestCallback) => {
			const handle = ++nextId;
			callbacks.set(handle, callback);
			return handle;
		},
		runNext: (timestampMs: number) => {
			const entry = callbacks.entries().next().value;
			if (entry === undefined) throw new Error("No frame is queued.");
			callbacks.delete(entry[0]);
			entry[1](timestampMs);
		},
	};
};

describe("DemandFrameLoop", () => {
	it("stops later callbacks from the same frame when an earlier callback closes it", () => {
		const fake = createFakeFrames();
		const laterWork = vi.fn();
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: fake.cancelFrameFn,
				reportCriticalFailureFn: vi.fn(),
				renderFn: vi.fn(),
				requestFrameFn: fake.requestFrameFn,
			}),
		);

		Effect.runSync(loop.scheduleFx(() => Effect.runSync(loop.closeFx)));
		Effect.runSync(loop.scheduleFx(laterWork));
		fake.runNext(10);

		expect(laterWork).not.toHaveBeenCalled();
	});

	it("honors cancellation of a later callback during the same frame", () => {
		const fake = createFakeFrames();
		const laterWork = vi.fn();
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: fake.cancelFrameFn,
				reportCriticalFailureFn: vi.fn(),
				renderFn: vi.fn(),
				requestFrameFn: fake.requestFrameFn,
			}),
		);
		let cancelLater = () => {};

		Effect.runSync(loop.scheduleFx(() => cancelLater()));
		cancelLater = Effect.runSync(loop.scheduleFx(laterWork));
		fake.runNext(10);

		expect(laterWork).not.toHaveBeenCalled();
	});

	it("poisons the loop after a renderer failure instead of spinning", () => {
		const fake = createFakeFrames();
		const reportCriticalFailure = vi.fn();
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: fake.cancelFrameFn,
				reportCriticalFailureFn: reportCriticalFailure,
				renderFn: () => {
					throw new Error("context lost");
				},
				requestFrameFn: fake.requestFrameFn,
			}),
		);
		Effect.runSync(loop.invalidateFx);
		fake.runNext(10);

		expect(reportCriticalFailure).toHaveBeenCalledOnce();
		Effect.runSync(loop.invalidateFx);
		expect(fake.callbacks).toHaveLength(0);
	});

	it("flushes the same owned pipeline synchronously and cancels its queued frame", () => {
		const fake = createFakeFrames();
		const cancelFrame = vi.fn(fake.cancelFrameFn);
		const order: string[] = [];
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: cancelFrame,
				reportCriticalFailureFn: vi.fn(),
				renderFn: () => order.push("render"),
				requestFrameFn: fake.requestFrameFn,
			}),
		);
		Effect.runSync(
			loop.scheduleFx(() => {
				order.push("work");
				Effect.runSync(loop.invalidateFx);
			}),
		);
		Effect.runSync(loop.addBeforeRenderListenerFx(() => order.push("prepare")));
		Effect.runSync(loop.scheduleAfterRenderFx(() => order.push("after")));
		const queuedFrame = fake.callbacks.keys().next().value;

		Effect.runSync(loop.flushFx);

		expect(order).toEqual([
			"work",
			"prepare",
			"render",
			"after",
		]);
		expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(queuedFrame);
		expect(fake.callbacks).toHaveLength(0);
		Effect.runSync(loop.flushFx);
		expect(order.slice(-2)).toEqual([
			"prepare",
			"render",
		]);
		Effect.runSync(loop.closeFx);
	});

	it("rejects a poisoned flush with its exact cause and cannot acknowledge a closed render", () => {
		const fake = createFakeFrames();
		const cause = new Error("context lost during native transition");
		const report = vi.fn();
		const after = vi.fn();
		const render = vi.fn(() => {
			throw cause;
		});
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: fake.cancelFrameFn,
				reportCriticalFailureFn: report,
				renderFn: render,
				requestFrameFn: fake.requestFrameFn,
			}),
		);
		Effect.runSync(loop.scheduleAfterRenderFx(after));

		expect(Effect.runSyncExit(loop.flushFx)).toEqual(Exit.die(cause));
		expect(Effect.runSyncExit(loop.flushFx)).toEqual(Exit.die(cause));
		expect(report).toHaveBeenCalledExactlyOnceWith(cause);
		expect(render).toHaveBeenCalledOnce();
		expect(after).not.toHaveBeenCalled();
		expect(fake.callbacks).toHaveLength(0);
		Effect.runSync(loop.closeFx);
		expect(Exit.isFailure(Effect.runSyncExit(loop.flushFx))).toBe(true);
		expect(render).toHaveBeenCalledOnce();
	});

	it("stops a synchronous flush when preparation retires the scene", () => {
		const fake = createFakeFrames();
		const render = vi.fn();
		const after = vi.fn();
		const loop = Effect.runSync(
			createDemandFrameLoopFx({
				cancelFrameFn: fake.cancelFrameFn,
				reportCriticalFailureFn: vi.fn(),
				renderFn: render,
				requestFrameFn: fake.requestFrameFn,
			}),
		);
		Effect.runSync(loop.addBeforeRenderListenerFx(() => Effect.runSync(loop.closeFx)));
		Effect.runSync(loop.scheduleAfterRenderFx(after));

		expect(Exit.isFailure(Effect.runSyncExit(loop.flushFx))).toBe(true);
		expect(render).not.toHaveBeenCalled();
		expect(after).not.toHaveBeenCalled();
		expect(fake.callbacks).toHaveLength(0);
	});
});
