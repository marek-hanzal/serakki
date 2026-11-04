// @vitest-environment jsdom
import { Effect } from "effect";
import { Group, Mesh, MeshBasicNodeMaterial, Scene, type Texture } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";
import {
	createTestTexture,
	createTestShadowMask,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
const masks = vi.hoisted(() => ({
	inputs: Array<Texture>(),
	outputs: Array<{
		shadow: ArtworkShadowMask;
		occlusion: ArtworkShadowMask;
	}>(),
	inputDisposals: Array<ReturnType<typeof vi.fn>>(),
	fail: false,
}));
vi.mock("~/tile-rendering/fx/createArtworkShadowTextureFx", () => ({
	createArtworkShadowTextureFx: (source: Texture) =>
		Effect.gen(function* () {
			masks.inputs.push(source);
			const dispose = vi.fn();
			source.addEventListener("dispose", dispose);
			masks.inputDisposals.push(dispose);
			if (masks.fail) return yield* Effect.fail(new Error("AO bake failed"));
			const output = {
				shadow: createTestShadowMask(createTestTexture()),
				occlusion: createTestShadowMask(createTestTexture()),
			};
			masks.outputs.push(output);
			return output;
		}),
}));

it("reuses Item AO for the real mask, retains one bake through color/camera frames and safely retires replaced or failed masks", () => {
	const context = {
		beginPath: vi.fn(),
		roundRect: vi.fn(),
		fill: vi.fn(),
		fillStyle: "",
	};
	const getContext = vi
		.spyOn(HTMLCanvasElement.prototype, "getContext")
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This geometry/ownership proof injects only canvas drawing; mask convolution has native execution evidence.
		.mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
	let prepareFn = () => {};
	const removeFn = vi.fn();
	const stage = new Group(),
		backgroundScene = new Scene();
	const application = {
		stage,
		backgroundScene,
		frames: {
			addBeforeRenderListenerFx: (listenerFn: () => void) =>
				Effect.sync(() => {
					prepareFn = listenerFn;
					return removeFn;
				}),
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Exterior AO borrows only a background scene and the demand-frame listener.
	} as unknown as SceneApplication;
	let geometry: SpaceGeometry = {
		width: 3,
		height: 2,
		mask: [
			{
				x: 1,
				y: 0,
			},
		],
	};
	let layout = readMainLayoutFn({
		boardWidth: 3,
		boardHeight: 2,
	});
	let color = 0xffffff;
	const owner = Effect.runSync(
		createBoardOcclusionFx({
			application,
			readGeometryFn: () => geometry,
			readLayoutFn: () => layout,
			readColorFn: () => color,
		}),
	);
	expect(masks.inputs).toHaveLength(0);
	color = 0x241b30;
	prepareFn();
	expect(masks.inputs).toHaveLength(1);
	const ratio = 512 / layout.width;
	expect(context.roundRect.mock.calls).toEqual([
		[
			0,
			0,
			layout.cellSize * ratio,
			layout.cellSize * ratio,
			0,
		],
		[
			2 * layout.cellSize * ratio,
			0,
			layout.cellSize * ratio,
			layout.cellSize * ratio,
			0,
		],
		[
			0,
			layout.cellSize * ratio,
			3 * layout.cellSize * ratio,
			layout.cellSize * ratio,
			0,
		],
	]);
	const mesh = backgroundScene.children[0];
	if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshBasicNodeMaterial))
		throw new Error("Missing native Board contact.");
	expect(mesh.material.map).toBe(masks.outputs[0]?.occlusion.texture);
	color = 0x765432;
	stage.position.set(60, 80, 0);
	stage.scale.setScalar(0.4);
	for (let index = 0; index < 30; index++) prepareFn();
	expect(masks.inputs).toHaveLength(1);
	expect(mesh.material.color.r).toBeCloseTo(0x76 / 255);
	geometry = {
		width: 4,
		height: 2,
		mask: [],
	};
	layout = readMainLayoutFn({
		boardWidth: 4,
		boardHeight: 2,
	});
	prepareFn();
	expect(masks.inputs).toHaveLength(2);
	expect(isTestTextureDisposed(masks.outputs[0]!.occlusion.texture)).toBe(true);
	expect(mesh.material.map).toBe(masks.outputs[1]?.occlusion.texture);
	masks.fail = true;
	geometry = {
		...geometry,
		mask: [
			{
				x: 2,
				y: 1,
			},
		],
	};
	expect(() => prepareFn()).toThrow("AO bake failed");
	expect(masks.inputDisposals[2]).toHaveBeenCalledOnce();
	expect(mesh.material.map).toBe(masks.outputs[1]?.occlusion.texture);
	const retiredWhileAttached: boolean[] = [];
	const mask = masks.outputs[1]!.occlusion.texture;
	const disposeFn = mask.dispose.bind(mask);
	vi.spyOn(mask, "dispose").mockImplementation(() => {
		retiredWhileAttached.push(mesh.parent !== null);
		disposeFn();
		throw new Error("Mask retirement failed");
	});
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Mask retirement failed");
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Mask retirement failed");
	prepareFn();
	expect(retiredWhileAttached).toEqual([
		false,
	]);
	expect(removeFn).toHaveBeenCalledOnce();
	expect(isTestTextureDisposed(mask)).toBe(true);
	getContext.mockRestore();
});
