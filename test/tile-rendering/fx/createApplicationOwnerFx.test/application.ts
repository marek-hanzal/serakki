import type { Effect } from "effect";
import { vi } from "vitest";

export interface ApplicationState {
	frameCloseFx: Effect.Effect<void> | null;
	invalidateFx: Effect.Effect<void> | null;
	instances: Array<{
		readonly canvas: HTMLCanvasElement;
		readonly destroy: ReturnType<typeof vi.fn>;
		readonly resize: ReturnType<typeof vi.fn>;
		readonly resolveInit: () => void;
		readonly rejectInit: (cause: unknown) => void;
	}>;
}

export const createPixiMockFn = (state: ApplicationState) => {
	class Application {
		readonly canvas = document.createElement("canvas");
		readonly renderer = {
			gl: {
				getExtension: () => ({}),
			},
			context: {
				webGLVersion: 2,
			},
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
			state.instances.push({
				canvas: this.canvas,
				destroy: this.destroy,
				resize: this.renderer.resize,
				resolveInit: () => this.resolveInit(),
				rejectInit: (cause) => this.rejectInit(cause),
			});
		}

		init() {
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
				autoStart: true,
				stop: vi.fn(),
			},
		},
	};
};

export const installResizeObserverFn = () => {
	let callbackFn = () => {};
	const observe = vi.fn();
	const disconnect = vi.fn();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(resizeFn: () => void) {
				callbackFn = resizeFn;
			}
			observe = observe;
			disconnect = disconnect;
		},
	);
	return {
		observe,
		disconnect,
		resizeFn: () => callbackFn(),
	};
};
