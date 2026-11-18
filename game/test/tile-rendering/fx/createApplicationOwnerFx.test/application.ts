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

export const createRendererMockFn = (state: ApplicationState) => {
	class WebGPURenderer {
		readonly domElement = document.createElement("canvas");
		readonly coordinateSystem = 2001;
		readonly setSize = vi.fn();
		readonly setPixelRatio = vi.fn();
		readonly setClearColor = vi.fn();
		private resolveInit: () => void = () => undefined;
		private rejectInit: (cause: unknown) => void = () => undefined;
		private initialized = false;
		readonly dispose = vi.fn(async () => {
			if (!this.initialized) throw new Error("The native renderer has not initialized.");
		});
		constructor() {
			state.instances.push({
				canvas: this.domElement,
				destroy: this.dispose,
				resize: this.setSize,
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
	}
	return {
		WebGPURenderer,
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
