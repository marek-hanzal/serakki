import { Effect } from "effect";
import { Material, RenderTarget, Scene, Texture, type Object3D } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { createAtmosphereFogFx } from "~/tile-rendering/fx/createAtmosphereFogFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

it("retires lazy fog allocations on disable, failed submission and close without destroying its borrowed light table", () => {
	let target: RenderTarget | null = null;
	const targets = new Set<RenderTarget>(),
		disposed = new Set<RenderTarget>();
	const materials = new Set<Material>();
	const render = vi.fn<
		(
			object: Object3D & {
				material?: Material;
			},
		) => void
	>((object) => {
		if (object.material) materials.add(object.material);
	});
	const application = {
		scene: new Scene(),
		backgroundScene: new Scene(),
		screen: {
			width: 1920,
			height: 1080,
		},
		view: {
			x: 960,
			y: 540,
			scale: 0.3,
		},
		renderer: {
			autoClear: false,
			getPixelRatio: () => 2,
			getRenderTarget: () => target,
			setRenderTarget: (next: RenderTarget | null) => {
				target = next;
				if (next && !targets.has(next)) {
					targets.add(next);
					next.addEventListener("dispose", () => disposed.add(next));
				}
			},
			render,
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only GPU submission is injected; native targets, materials and scene ownership remain real.
	} as unknown as SceneApplication;
	const source = new Texture(),
		sourceDispose = vi.spyOn(source, "dispose");
	const owner = Effect.runSync(createAtmosphereFogFx(application));
	Effect.runSync(owner.updateFx(undefined));
	expect(render).not.toHaveBeenCalled();
	expect(application.scene.fogNode).toBeFalsy();
	expect(application.backgroundScene.children).toHaveLength(0);
	const frame: createAtmosphereFogFx.Frame = {
		board: readMainLayoutFn({
			boardWidth: 12,
			boardHeight: 12,
		}),
		field: new Float32Array(33 * 33 * 8),
		fieldSize: 33,
		height: 0.7,
		sourceCount: 0,
		sources: source,
		sourceVersion: 0,
	};
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalled();
	expect(application.scene.fogNode).toBeTruthy();
	expect(application.backgroundScene.children).toHaveLength(0);
	render.mockClear();
	Effect.runSync(owner.updateFx(frame));
	expect(render).not.toHaveBeenCalled();
	application.view.x += 20;
	application.view.scale = 1.4;
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalled();
	expect(target).toBeNull();
	expect(application.renderer.autoClear).toBe(false);
	for (const retained of targets) {
		expect(retained.width).toBeLessThanOrEqual(1280);
		expect(retained.height).toBeLessThanOrEqual(514);
	}
	render.mockClear();
	Effect.runSync(owner.updateFx(undefined));
	expect(disposed.size).toBe(2);
	expect(application.scene.fogNode).toBeNull();
	expect(application.backgroundScene.children).toHaveLength(0);
	Effect.runSync(owner.updateFx(undefined));
	expect(render).not.toHaveBeenCalled();
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalled();
	render.mockImplementationOnce(() => {
		throw new Error("Fog GPU submission failed");
	});
	expect(() =>
		Effect.runSync(
			owner.updateFx({
				...frame,
				sourceVersion: 1,
			}),
		),
	).toThrow("Fog GPU submission failed");
	expect(target).toBeNull();
	expect(application.renderer.autoClear).toBe(false);
	const material = Array.from(materials).at(-1)!;
	const disposeFn = material.dispose.bind(material);
	vi.spyOn(material, "dispose").mockImplementation(() => {
		disposeFn();
		throw new Error("Fog material close failed");
	});
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Fog material close failed");
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Fog material close failed");
	expect(disposed.size).toBe(4);
	expect(application.scene.fogNode).toBeNull();
	expect(application.backgroundScene.children).toHaveLength(0);
	expect(sourceDispose).not.toHaveBeenCalled();
	const count = render.mock.calls.length;
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalledTimes(count);
	source.dispose();
});
