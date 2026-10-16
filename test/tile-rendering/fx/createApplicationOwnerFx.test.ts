// @vitest-environment jsdom

import { Cause, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";

const applicationState = vi.hoisted(
	(): {
		tickerAutoStart: boolean;
		readonly tickerPolicy: string[];
		instances: Array<{
			readonly canvas: HTMLCanvasElement;
			readonly destroy: ReturnType<typeof vi.fn>;
			readonly resolveInit: () => void;
			readonly rejectInit: (cause: unknown) => void;
		}>;
	} => ({
		tickerAutoStart: true,
		tickerPolicy: [],
		instances: [],
	}),
);

vi.mock("pixi.js", () => {
	class Application {
		readonly canvas = document.createElement("canvas");
		readonly renderer = {
			events: {
				mapPositionToPoint: vi.fn(),
			},
			resize: vi.fn(),
		};
		readonly screen = {
			height: 1,
			width: 1,
		};
		readonly stage = {};
		readonly ticker = {
			stop: vi.fn(),
		};
		private resolveInit: () => void = () => undefined;
		private rejectInit: (cause: unknown) => void = () => undefined;
		private initialized = false;
		readonly destroy = vi.fn(() => {
			if (!this.initialized) throw new Error("Pixi has no initialized renderer.");
			this.canvas.remove();
		});

		constructor() {
			applicationState.instances.push({
				canvas: this.canvas,
				destroy: this.destroy,
				resolveInit: () => this.resolveInit(),
				rejectInit: (cause) => this.rejectInit(cause),
			});
		}

		init() {
			applicationState.tickerPolicy.push("native-init");
			return new Promise<void>((resolve, reject) => {
				this.resolveInit = () => {
					this.initialized = true;
					resolve();
				};
				this.rejectInit = reject;
			});
		}

		render() {}
	}

	return {
		Application,
		Ticker: {
			system: {
				get autoStart() {
					return applicationState.tickerAutoStart;
				},
				set autoStart(value: boolean) {
					applicationState.tickerPolicy.push("ticker-policy");
					applicationState.tickerAutoStart = value;
				},
				stop: vi.fn(() => applicationState.tickerPolicy.push("ticker-stop")),
			},
		},
	};
});

vi.mock("~/tile-rendering/fx/createDemandFrameLoopFx", () => ({
	createDemandFrameLoopFx: () =>
		Effect.succeed({
			closeFx: Effect.void,
			invalidateFx: Effect.void,
		}),
}));

import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";

describe("Pixi application owner", () => {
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
