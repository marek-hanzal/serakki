// @vitest-environment jsdom
import { Effect } from "effect";
import { Application, CanvasSource, Sprite, Texture } from "pixi.js";
import { expect, it, vi } from "vitest";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";

const masks = vi.hoisted(
	(): {
		inputs: Texture[];
		outputs: {
			shadow: Texture;
			occlusion: Texture;
		}[];
		fail: boolean;
	} => ({
		inputs: [],
		outputs: [],
		fail: false,
	}),
);
vi.mock("~/tile-rendering/fx/createArtworkShadowTextureFx", () => ({
	createArtworkShadowTextureFx: (source: Texture) =>
		Effect.gen(function* () {
			masks.inputs.push(source);
			if (masks.fail) return yield* Effect.fail(new Error("AO bake failed"));
			const textureFn = () =>
				new Texture({
					source: new CanvasSource({
						resource: document.createElement("canvas"),
					}),
				});
			const output = {
				shadow: textureFn(),
				occlusion: textureFn(),
			};
			masks.outputs.push(output);
			return output;
		}),
}));

// Protects the geometry-only bake and GPU ownership boundary; convolution pixels use a native proof.
it("reuses Item AO for the real mask, retains one bake through color/camera frames and safely retires replaced or failed masks", () => {
	const context = {
		scale: vi.fn(),
		translate: vi.fn(),
		beginPath: vi.fn(),
		roundRect: vi.fn(),
		fill: vi.fn(),
		fillStyle: "",
	};
	const getContext = vi
		.spyOn(HTMLCanvasElement.prototype, "getContext")
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This owner requests only 2D; the DOM overload also permits GPU contexts. Native convolution is verified separately.
		.mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
	const app = new Application();
	let prepareFn: () => void = () => undefined;
	const removeFn = vi.fn();
	const application: PixiApplicationOwner = {
		app,
		stage: app.stage,
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => undefined),
		closeFx: Effect.void,
		frames: {
			closeFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.void,
			reportCriticalFailureFn: () => undefined,
			scheduleFx: () => Effect.succeed(() => undefined),
			scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
			addBeforeRenderListenerFx: (listenerFn) =>
				Effect.sync(() => {
					prepareFn = listenerFn;
					return removeFn;
				}),
		},
	};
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
	expect(context.roundRect.mock.calls).toEqual([
		[
			0,
			0,
			512,
			512,
			0,
		],
		[
			1024,
			0,
			512,
			512,
			0,
		],
		[
			0,
			512,
			1536,
			512,
			0,
		],
	]);
	const sprite = app.stage.children.find((child): child is Sprite => child instanceof Sprite)!;
	expect(sprite.texture).toBe(masks.outputs[0]!.occlusion);
	color = 0x765432;
	app.stage.position.set(60, 80);
	app.stage.scale.set(0.4);
	for (let index = 0; index < 30; index++) prepareFn();
	expect(masks.inputs).toHaveLength(1);
	expect(sprite.tint).toBe(color);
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
	expect(masks.outputs[0]!.occlusion.destroyed).toBe(true);
	expect(sprite.texture).toBe(masks.outputs[1]!.occlusion);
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
	expect(masks.inputs[2]!.destroyed).toBe(true);
	expect(sprite.texture).toBe(masks.outputs[1]!.occlusion);
	expect(sprite.texture.destroyed).toBe(false);
	const retiredWhileSpriteAlive: boolean[] = [];
	const originalDestroyFn = masks.outputs[1]!.occlusion.destroy.bind(masks.outputs[1]!.occlusion);
	vi.spyOn(masks.outputs[1]!.occlusion, "destroy").mockImplementation((destroySource) => {
		retiredWhileSpriteAlive.push(!sprite.destroyed);
		originalDestroyFn(destroySource);
		throw new Error("Mask retirement failed");
	});
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Mask retirement failed");
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Mask retirement failed");
	prepareFn();
	expect(retiredWhileSpriteAlive).toEqual([
		false,
	]);
	expect(removeFn).toHaveBeenCalledOnce();
	expect(masks.outputs[1]!.occlusion.destroyed).toBe(true);
	getContext.mockRestore();
});
