import type { Group, OrthographicCamera, Quaternion, Scene, WebGPURenderer } from "three/webgpu";
import type { Effect } from "effect";
import type { SceneView } from "~/tile-rendering/type/SceneView";

import type { createAtmosphereBloomFx } from "~/tile-rendering/fx/createAtmosphereBloomFx";
import type { createAtmosphereFogFx } from "~/tile-rendering/fx/createAtmosphereFogFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

/**
 * Required native WebGPU application: there is no WebGL fallback and no DOM gameplay mirror.
 * Authored Board XY stays canonical; the stage reflects authored Y into native world Y and the
 * counter-reflected billboard quaternion keeps artwork upright. Projection and its ground inverse
 * are the only camera/input seam.
 */
export interface SceneApplication {
	readonly canvas: HTMLCanvasElement;
	readonly renderer: WebGPURenderer;
	readonly scene: Scene;
	readonly backgroundScene: Scene;
	readonly camera: OrthographicCamera;
	readonly billboardQuaternion: Quaternion;
	readonly stage: Group;
	readonly screen: {
		width: number;
		height: number;
	};
	readonly view: SceneView;
	readonly updateViewFx: Effect.Effect<void>;
	readonly projectFn: (point: {
		readonly x: number;
		readonly y: number;
		readonly z?: number;
	}) => {
		readonly x: number;
		readonly y: number;
	};
	readonly unprojectFn: (point: { readonly x: number; readonly y: number }) => {
		readonly x: number;
		readonly y: number;
	};
	/** Screen-space bounds at unit scale of a Board rectangle anchored at the world origin. */
	readonly readProjectedBoundsFn: (board: { readonly width: number; readonly height: number }) => {
		readonly x: number;
		readonly y: number;
		readonly width: number;
		readonly height: number;
	};
	readonly frames: DemandFrameLoop;
	/** Loading holders stop automatic partial renders; an explicit flush still warms the complete frame. */
	readonly setRenderingSuspendedFx: (suspended: boolean, owner: object) => Effect.Effect<void>;
	/** Compiles the prepared main pass cooperatively before its first complete render. */
	readonly prepareRenderingFx: Effect.Effect<void, unknown>;
	readonly atmosphereBloom: createAtmosphereBloomFx.Owner;
	readonly atmosphereFog: createAtmosphereFogFx.Owner;
	readonly readCanvasPointFn: (
		clientX: number,
		clientY: number,
	) => {
		readonly x: number;
		readonly y: number;
	} | null;
	readonly addResizeListenerFx: (
		listenerFn: () => void,
	) => Effect.Effect<() => void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
