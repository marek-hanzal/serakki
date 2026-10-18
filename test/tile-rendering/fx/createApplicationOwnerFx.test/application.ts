import type { Effect } from "effect";
import { vi } from "vitest";

export interface ApplicationState {
	tickerAutoStart: boolean;
	readonly tickerPolicy: string[];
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
			state.tickerPolicy.push("native-init");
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
					return state.tickerAutoStart;
				},
				set autoStart(value: boolean) {
					state.tickerPolicy.push("ticker-policy");
					state.tickerAutoStart = value;
				},
				stop: vi.fn(() => state.tickerPolicy.push("ticker-stop")),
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
