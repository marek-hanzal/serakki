// @vitest-environment jsdom

import { Effect, Exit } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

const createFakeFrames = () => {
	let nextId = 0;
	const callbacks = new Map<number, FrameRequestCallback>();
	vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
		const handle = ++nextId;
		callbacks.set(handle, callback);
		return handle;
	});
	const cancelFrame = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((handle) => {
		callbacks.delete(handle);
	});
	return {
		callbacks,
		cancelFrame,
		runNext: (timestampMs: number) => {
			const entry = callbacks.entries().next().value;
			if (entry === undefined) throw new Error("No frame is queued.");
			callbacks.delete(entry[0]);
			entry[1](timestampMs);
		},
	};
};

const loops: DemandFrameLoop[] = [];
const createLoop = (props: Parameters<typeof createDemandFrameLoopFx>[0]) => {
	const loop = Effect.runSync(createDemandFrameLoopFx(props));
	loops.push(loop);
	return loop;
};

afterEach(() => {
	for (const loop of loops.splice(0)) Effect.runSync(loop.closeFx);
	vi.restoreAllMocks();
});

describe("DemandFrameLoop", () => {
	it("stops later callbacks from the same frame when an earlier callback closes it", () => {
		const fake = createFakeFrames();
		const laterWork = vi.fn();
		const loop = createLoop({
			reportCriticalFailureFn: vi.fn(),
			renderFn: vi.fn(),
			isSuspendedFn: () => false,
		});

		Effect.runSync(loop.scheduleFx(() => Effect.runSync(loop.closeFx)));
		Effect.runSync(loop.scheduleFx(laterWork));
		fake.runNext(10);

		expect(laterWork).not.toHaveBeenCalled();
	});

	it("honors cancellation of a later callback during the same frame", () => {
		const fake = createFakeFrames();
		const laterWork = vi.fn();
		const loop = createLoop({
			reportCriticalFailureFn: vi.fn(),
			renderFn: vi.fn(),
			isSuspendedFn: () => false,
		});
		let cancelLater = () => {};

		Effect.runSync(loop.scheduleFx(() => cancelLater()));
		cancelLater = Effect.runSync(loop.scheduleFx(laterWork));
		fake.runNext(10);

		expect(laterWork).not.toHaveBeenCalled();
	});

	it("flushes the same owned pipeline synchronously and cancels its queued frame", () => {
		const fake = createFakeFrames();
		const order: string[] = [];
		let suspended = false;
		const loop = createLoop({
			reportCriticalFailureFn: vi.fn(),
			renderFn: () => order.push("render"),
			isSuspendedFn: () => suspended,
		});
		Effect.runSync(
			loop.scheduleFx(() => {
				order.push("work");
				Effect.runSync(loop.invalidateFx);
			}),
		);
		Effect.runSync(loop.addBeforeRenderListenerFx(() => order.push("prepare")));
		Effect.runSync(loop.scheduleAfterRenderFx(() => order.push("after")));
		const queuedFrame = fake.callbacks.keys().next().value;
		suspended = true;
		Effect.runSync(loop.prepareFx);
		expect(order).toEqual([
			"work",
			"prepare",
		]);
		expect(fake.callbacks).toHaveLength(0);

		Effect.runSync(loop.flushFx);

		expect(order).toEqual([
			"work",
			"prepare",
			"prepare",
			"render",
			"after",
		]);
		expect(fake.cancelFrame).toHaveBeenCalledExactlyOnceWith(queuedFrame);
		expect(fake.callbacks).toHaveLength(0);
		Effect.runSync(loop.scheduleAfterRenderFx(() => order.push("resumed")));
		expect(fake.callbacks).toHaveLength(0);
		Effect.runSync(loop.flushFx);
		expect(order.slice(-3)).toEqual([
			"prepare",
			"render",
			"resumed",
		]);
		suspended = false;
		Effect.runSync(loop.invalidateFx);
		fake.runNext(100);
		expect(order.slice(-2)).toEqual([
			"prepare",
			"render",
		]);
	});

	it("rejects a poisoned flush with its exact cause and cannot acknowledge a closed render", () => {
		const fake = createFakeFrames();
		const cause = new Error("context lost during native transition");
		const report = vi.fn();
		const after = vi.fn();
		const render = vi.fn(() => {
			throw cause;
		});
		const loop = createLoop({
			reportCriticalFailureFn: report,
			renderFn: render,
			isSuspendedFn: () => false,
		});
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
		const loop = createLoop({
			reportCriticalFailureFn: vi.fn(),
			renderFn: render,
			isSuspendedFn: () => false,
		});
		Effect.runSync(loop.addBeforeRenderListenerFx(() => Effect.runSync(loop.closeFx)));
		Effect.runSync(loop.scheduleAfterRenderFx(after));

		expect(Exit.isFailure(Effect.runSyncExit(loop.flushFx))).toBe(true);
		expect(render).not.toHaveBeenCalled();
		expect(after).not.toHaveBeenCalled();
		expect(fake.callbacks).toHaveLength(0);
	});
});
