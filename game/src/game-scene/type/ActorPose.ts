import type { Group } from "three/webgpu";

export interface ActorPose {
	readonly layer: Group;
	readonly size: number;
	readonly x: number;
	readonly y: number;
}
