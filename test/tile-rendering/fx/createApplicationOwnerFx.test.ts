// @vitest-environment jsdom

import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type ApplicationState,
	installResizeObserverFn,
} from "./createApplicationOwnerFx.test/application";

const applicationState = vi.hoisted(
	(): ApplicationState => ({
		tickerAutoStart: true,
		tickerPolicy: [],
		frameCloseFx: null,
		invalidateFx: null,
		instances: [],
	}),
);

vi.mock("pixi.js", async () => {
	const { createPixiMockFn } = await import("./createApplicationOwnerFx.test/application");
	return createPixiMockFn(applicationState);
});

vi.mock("~/tile-rendering/fx/createDemandFrameLoopFx", () => ({
	createDemandFrameLoopFx: () =>
		Effect.succeed({
			closeFx: applicationState.frameCloseFx ?? Effect.void,
			invalidateFx: applicationState.invalidateFx ?? Effect.void,
		}),
}));

import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";

describe("Pixi application owner", () => {
	beforeEach(() => {
		applicationState.frameCloseFx = null;
		applicationState.invalidateFx = null;
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});
	const acquireFn = async () => {
		const host = document.createElement("div");
		const pending = Effect.runPromise(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		instance.resolveInit();
		return {
			host,
			instance,
			owner: await pending,
		};
	};

	it("retains native destroy defects as the shared close settlement", async () => {
		const { owner, instance } = await acquireFn();
		const defect = new Error("GPU destruction failed.");
		instance.destroy.mockImplementation(() => {
			throw defect;
		});
		const first = await Effect.runPromiseExit(owner.closeFx);
		const second = await Effect.runPromiseExit(owner.closeFx);
		expect(Exit.isFailure(first)).toBe(true);
		expect(Exit.isFailure(second)).toBe(true);
		if (Exit.isFailure(first) && Exit.isFailure(second)) {
			expect(first.cause.reasons).toHaveLength(1);
			const reason = first.cause.reasons[0];
			expect(reason && Cause.isDieReason(reason) ? reason.defect : undefined).toBe(defect);
			expect(second.cause).toBe(first.cause);
		}
		expect(instance.destroy).toHaveBeenCalledOnce();
	});

	it("retires every DOM and native owner while retaining all cleanup Causes", async () => {
		const observer = installResizeObserverFn();
		const removeListener = vi.spyOn(window, "removeEventListener");
		const frameCause = Cause.combine(Cause.die(new Error("frame close")), Cause.interrupt(91));
		applicationState.frameCloseFx = Effect.failCause(frameCause);
		const { owner, instance } = await acquireFn();
		const observerDefect = new Error("observer disconnect");
		const nativeDefect = new Error("native destroy");
		observer.disconnect.mockImplementation(() => {
			throw observerDefect;
		});
		instance.destroy.mockImplementation(() => {
			throw nativeDefect;
		});
		const result = await Effect.runPromiseExit(owner.closeFx);
		expect(Exit.isFailure(result)).toBe(true);
		if (Exit.isFailure(result)) {
			expect(result.cause.reasons).toMatchObject([
				{
					_tag: "Die",
					defect: observerDefect,
				},
				...frameCause.reasons,
				{
					_tag: "Die",
					defect: nativeDefect,
				},
			]);
			expect(result.cause.reasons[1]).toBe(frameCause.reasons[0]);
			expect(result.cause.reasons[2]).toBe(frameCause.reasons[1]);
		}
		const repeated = await Effect.runPromiseExit(owner.closeFx);
		if (Exit.isFailure(result) && Exit.isFailure(repeated))
			expect(repeated.cause).toBe(result.cause);
		expect(Exit.isFailure(repeated)).toBe(true);
		expect(removeListener).toHaveBeenCalledWith("resize", expect.any(Function));
		expect(instance.destroy).toHaveBeenCalledOnce();
	});

	it("joins concurrent and interrupted close callers before native destruction", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				const frameCloseFn = vi.fn();
				applicationState.frameCloseFx = Effect.sync(frameCloseFn).pipe(
					Effect.andThen(Deferred.succeed(entered, undefined)),
					Effect.andThen(Deferred.await(release)),
				);
				const { owner, instance } = yield* Effect.promise(acquireFn);
				const first = yield* Effect.forkChild(owner.closeFx);
				yield* Deferred.await(entered);
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(first));
				const second = yield* Effect.forkChild(owner.closeFx);
				yield* Effect.yieldNow;
				expect(first.pollUnsafe()).toBeUndefined();
				expect(second.pollUnsafe()).toBeUndefined();
				expect(instance.destroy).not.toHaveBeenCalled();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(second);
				yield* owner.closeFx;
				expect(frameCloseFn).toHaveBeenCalledOnce();
				expect(instance.destroy).toHaveBeenCalledOnce();
			}),
		);
	});

	it("ignores already queued resize delivery after retirement starts", async () => {
		const observer = installResizeObserverFn();
		const { owner, host, instance } = await acquireFn();
		const listenerFn = vi.fn();
		await Effect.runPromise(owner.addResizeListenerFx(listenerFn));
		Object.defineProperty(host, "clientWidth", {
			value: 50,
		});
		await Effect.runPromise(owner.closeFx);
		observer.resizeFn();
		expect(instance.resize).not.toHaveBeenCalled();
		expect(listenerFn).not.toHaveBeenCalled();
	});

	it.each([
		"observe",
		"invalidate",
	] as const)("rolls back all admitted resources after %s fails", async (boundary) => {
		const observer = installResizeObserverFn();
		const removeListener = vi.spyOn(window, "removeEventListener");
		const frameCloseFn = vi.fn();
		applicationState.frameCloseFx = Effect.sync(frameCloseFn);
		const acquisitionDefect = new Error(`failed ${boundary}`);
		if (boundary === "observe")
			observer.observe.mockImplementation(() => {
				throw acquisitionDefect;
			});
		else applicationState.invalidateFx = Effect.die(acquisitionDefect);
		const pending = Effect.runPromiseExit(
			createApplicationOwnerFx({
				host: document.createElement("div"),
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		const cleanupDefect = new Error("native cleanup failed");
		instance.destroy.mockImplementation(() => {
			throw cleanupDefect;
		});
		instance.resolveInit();
		const result = await pending;
		expect(Exit.isFailure(result)).toBe(true);
		if (Exit.isFailure(result))
			expect(result.cause.reasons).toMatchObject([
				{
					_tag: "Die",
					defect: acquisitionDefect,
				},
				{
					_tag: "Die",
					defect: cleanupDefect,
				},
			]);
		expect(observer.disconnect).toHaveBeenCalledOnce();
		expect(frameCloseFn).toHaveBeenCalledOnce();
		expect(instance.destroy).toHaveBeenCalledOnce();
		if (boundary === "invalidate")
			expect(removeListener).toHaveBeenCalledWith("resize", expect.any(Function));
	});

	it("keeps native init rejection when best-effort native cleanup also throws", async () => {
		const acquisitionFailure = new Error("native init failed");
		const pending = Effect.runPromiseExit(
			createApplicationOwnerFx({
				host: document.createElement("div"),
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		instance.rejectInit(acquisitionFailure);
		const result = await pending;
		expect(Exit.isFailure(result)).toBe(true);
		if (Exit.isFailure(result)) {
			expect(result.cause.reasons).toHaveLength(1);
			const reason = result.cause.reasons[0];
			expect(reason && Cause.isFailReason(reason) ? reason.error : undefined).toBe(
				acquisitionFailure,
			);
		}
		expect(instance.destroy).toHaveBeenCalledOnce();
	});
	it("defers system ticker policy until acquisition executes before native init", async () => {
		vi.resetModules();
		applicationState.tickerAutoStart = true;
		applicationState.tickerPolicy.length = 0;
		const { createApplicationOwnerFx: acquireFx } = await import(
			"~/tile-rendering/fx/createApplicationOwnerFx"
		);
		expect(applicationState.tickerAutoStart).toBe(true);
		expect(applicationState.tickerPolicy).toEqual([]);
		const count = applicationState.instances.length;
		const program = acquireFx({
			host: document.createElement("div"),
			reportCriticalFailureFn: vi.fn(),
		});
		expect(applicationState.tickerPolicy).toEqual([]);
		expect(applicationState.instances).toHaveLength(count);

		const pending = Effect.runPromise(program);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		expect(applicationState.tickerAutoStart).toBe(false);
		expect(applicationState.tickerPolicy).toEqual([
			"ticker-policy",
			"ticker-stop",
			"native-init",
		]);
		instance.resolveInit();
		const owner = await pending;
		await Effect.runPromise(owner.closeFx);
		expect(instance.destroy).toHaveBeenCalledOnce();
		expect(applicationState.tickerAutoStart).toBe(false);
	});

	it("joins interrupted native init before destroying its late allocations without publishing a canvas", async () => {
		const host = document.createElement("div");
		const controller = new AbortController();
		let settled = false;
		const pending = Effect.runPromiseExit(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			settled = true;
			return exit;
		});
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		controller.abort();
		await Promise.resolve();
		expect(settled).toBe(false);
		expect(instance.destroy).not.toHaveBeenCalled();

		instance.resolveInit();
		const exit = await pending;
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(instance.destroy).toHaveBeenCalledTimes(1);
		expect(host.childElementCount).toBe(0);
	});

	it("settles a rejected native init before best-effort rollback after interruption", async () => {
		const host = document.createElement("div");
		const controller = new AbortController();
		const pending = Effect.runPromiseExit(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
			{
				signal: controller.signal,
			},
		);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		controller.abort();
		expect(instance.destroy).not.toHaveBeenCalled();
		instance.rejectInit(new Error("Native init failed."));
		expect(Exit.isFailure(await pending)).toBe(true);
		expect(instance.destroy).toHaveBeenCalledTimes(1);
		expect(host.childElementCount).toBe(0);
	});
	it("routes Pixi hit coordinates through the same live canvas mapper exposed to the camera", async () => {
		const host = document.createElement("div");
		const pending = Effect.runPromise(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const instance = applicationState.instances.at(-1);
		if (instance === undefined) throw new Error("Expected a Pixi application.");
		instance.resolveInit();
		const owner = await pending;
		const bounds = vi
			.spyOn(owner.app.canvas, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(20, 40, 200, 100));
		const point = {
			x: 0,
			y: 0,
		};
		owner.app.renderer.events.mapPositionToPoint(point, 120, 65);
		expect(point).toEqual(owner.readCanvasPointFn(120, 65));
		expect(point).toEqual({
			x: 0.5,
			y: 0.25,
		});
		bounds.mockReturnValue(new DOMRect(20, -360, 200, 100));
		owner.app.renderer.events.mapPositionToPoint(point, 120, -335);
		expect(point).toEqual({
			x: 0.5,
			y: 0.25,
		});
		await Effect.runPromise(owner.closeFx);
	});

	it("never lets an older async initialization replace a newer host owner", async () => {
		const host = document.createElement("div");
		const first = Effect.runPromise(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const second = Effect.runPromise(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn: vi.fn(),
			}),
		);
		const firstApp = applicationState.instances.at(-2);
		const secondApp = applicationState.instances.at(-1);
		if (firstApp === undefined || secondApp === undefined) {
			throw new Error("Expected two Pixi applications.");
		}

		secondApp.resolveInit();
		const secondOwner = await second;
		expect(host.firstElementChild).toBe(secondApp.canvas);
		firstApp.resolveInit();
		await expect(first).rejects.toThrow("newer Pixi application");
		expect(host.firstElementChild).toBe(secondApp.canvas);

		await Effect.runPromise(secondOwner.closeFx);
	});
});
