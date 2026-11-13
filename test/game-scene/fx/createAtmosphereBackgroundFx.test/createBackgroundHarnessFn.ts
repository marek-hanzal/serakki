import { Effect } from "effect";
import {
	ConstNode,
	Group,
	Mesh,
	MeshBasicNodeMaterial,
	type Node,
	type Object3D,
	OperatorNode,
	RenderTarget,
	Scene,
	Texture,
	UniformNode,
	Vector4,
} from "three/webgpu";
import { vi } from "vitest";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

interface Pose {
	readonly weights: number[];
	readonly offsets: number[];
	readonly placements: Vector4[];
	readonly images: Texture[];
}

const readPoseFn = (object: Object3D | undefined): Pose => {
	if (!(object instanceof Mesh) || !(object.material instanceof MeshBasicNodeMaterial))
		throw new Error("Missing Background material");
	const result: Pose = {
		weights: [],
		offsets: [],
		placements: [],
		images: [],
	};
	const visited = new Set<Node>();
	// Observe the actual submitted Three graph's values; do not simulate shader execution.
	object.material.colorNode?.traverse((node) => {
		if (visited.has(node)) return;
		visited.add(node);
		if (node instanceof UniformNode) {
			if (typeof node.value === "number") result.weights.push(node.value);
			if (node.value instanceof Vector4) {
				result.offsets.push(node.value.w);
				result.placements.push(node.value.clone());
			}
			if (node.value instanceof Texture) result.images.push(node.value);
		}
		if (
			node instanceof OperatorNode &&
			node.op === "*" &&
			node.bNode instanceof ConstNode &&
			typeof node.bNode.value === "number"
		)
			result.weights.push(node.bNode.value);
	});
	return result;
};

export const createBackgroundHarnessFn = () => {
	let currentTarget: RenderTarget | null = null;
	const captures = new Set<RenderTarget>(),
		disposed = new Set<RenderTarget>();
	const rendered: Pose[] = [];
	const renderFn = vi.fn((object: Object3D) => {
		if (object instanceof Mesh && currentTarget !== null) {
			captures.add(currentTarget);
			rendered.push(readPoseFn(object));
		}
	});
	const renderer = {
		autoClear: true,
		getPixelRatio: () => 1,
		getRenderTarget: () => currentTarget,
		setRenderTarget: (target: RenderTarget | null) => {
			currentTarget = target;
			if (target !== null) target.addEventListener("dispose", () => disposed.add(target));
		},
		render: renderFn,
	};
	let listenerFn: () => void = () => undefined;
	const application = {
		renderer,
		backgroundScene: new Scene(),
		stage: new Group(),
		screen: {
			width: 800,
			height: 600,
		},
		view: {
			x: 0,
			y: 0,
			scale: 1,
		},
		readProjectedBoundsFn: (layout: { x: number; y: number; width: number; height: number }) =>
			layout,
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => undefined),
		closeFx: Effect.void,
		frames: {
			closeFx: Effect.void,
			prepareFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.void,
			reportCriticalFailureFn: () => undefined,
			addBeforeRenderListenerFx: (nextFn: () => void) =>
				Effect.sync(() => {
					listenerFn = nextFn;
					return () => {
						listenerFn = () => undefined;
					};
				}),
			scheduleFx: () => Effect.succeed(() => undefined),
			scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only renderer submission is replaced; actual Three resources and the owner's lifecycle execute.
	} as unknown as SceneApplication;
	return {
		application,
		beforeRenderFn: () => listenerFn(),
		captures,
		disposed,
		renderFn,
		rendered,
		readPoseFn,
	};
};
