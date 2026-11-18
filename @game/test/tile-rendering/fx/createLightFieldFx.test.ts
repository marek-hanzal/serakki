import { Effect } from "effect";
import {
	BufferGeometry,
	Mesh,
	MeshBasicNodeMaterial,
	RenderTarget,
	type Object3D,
} from "three/webgpu";
import { expect, it, vi } from "vitest";
import {
	createTestTexture,
	createTestShadowMask,
} from "~test/tile-rendering/support/createTestTexture";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

// The old screen-shadow handoff proof now belongs to the Board-space mask owner.
it("keeps two lazy shadow snapshots through repeated retarget, resize, failure and close", () => {
	let target: RenderTarget | null = null;
	const captures = new Set<RenderTarget>(),
		disposed = new Set<RenderTarget>();
	const render = vi.fn<(object: Object3D) => void>();
	const renderer = {
		autoClear: false,
		getRenderTarget: () => target,
		setRenderTarget: (next: RenderTarget | null) => {
			target = next;
			if (next !== null) next.addEventListener("dispose", () => disposed.add(next));
		},
		render,
	};
	const application = {
		renderer,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: GPU submission alone is injected; native masks, snapshots and material lifetimes are real.
	} as unknown as SceneApplication;
	const ground = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial());
	const owner = Effect.runSync(
		createLightFieldFx({
			application,
			ground,
		}),
	);
	Effect.runSync(owner.captureFx);
	expect(render).not.toHaveBeenCalled();
	const frame: createLightFieldFx.Frame = {
		cellSize: 512,
		board: {
			x: 0,
			y: 0,
			width: 1536,
			height: 1024,
		},
		sources: Array.from(
			{
				length: 16,
			},
			(_, index) => ({
				ownerId: `lamp:${index}`,
				x: index % 4,
				y: Math.floor(index / 4),
				falloff: "physical" as const,
				radius: 5,
				color: 0xffffff,
				intensity: 0.1,
				saturation: 1,
			}),
		),
		casters: [],
		lighting: {
			ground: new Float32Array(8),
			size: 1,
			bodyKey: [],
			policyKey: [],
			sampleFn: () => readAtmosphereLightingFn(undefined, 720),
		},
	};
	Effect.runSync(owner.updateFx(frame));
	const stableCalls = render.mock.calls.length;
	expect(stableCalls).toBe(1);
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalledTimes(stableCalls);
	const sourceVersion = owner.readSourceVersionFn();
	Effect.runSync(
		owner.updateFx({
			...frame,
			sources: frame.sources.map((source, index) =>
				index === 0
					? {
							...source,
							x: 1.25,
							color: 0xff0000,
						}
					: source,
			),
		}),
	);
	expect(render).toHaveBeenCalledTimes(stableCalls);
	expect(owner.readSourceVersionFn()).toBe(sourceVersion + 1);
	const sourceData: unknown = owner.sourceTexture.image.data;
	if (!(sourceData instanceof Float32Array)) throw new Error("Missing packed lamp data.");
	expect(sourceData[0]).toBe(1.25);
	expect(sourceData[4]).toBeGreaterThan(0);
	expect(sourceData[5]).toBe(0);
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalledTimes(stableCalls);
	for (let index = 0; index < 5; index++) {
		render.mockImplementationOnce(() => {
			if (target !== null) captures.add(target);
		});
		Effect.runSync(owner.captureFx);
		Effect.runSync(
			owner.updateFx({
				...frame,
				lighting: {
					...frame.lighting,
					shadowProgress: 0.5,
				},
			}),
		);
	}
	expect(captures.size).toBe(2);
	for (const capture of captures) {
		expect(capture.width).toBe(512);
		expect(capture.height).toBe(512);
	}
	Effect.runSync(
		owner.updateFx({
			...frame,
			board: {
				...frame.board,
				width: 4096,
				height: 3072,
			},
		}),
	);
	render.mockImplementationOnce(() => {
		throw new Error("GPU composition failed");
	});
	expect(() => Effect.runSync(owner.captureFx)).toThrow("GPU composition failed");
	expect(target).toBeNull();
	expect(renderer.autoClear).toBe(false);
	expect(
		[
			...captures,
		].every((capture) => !disposed.has(capture)),
	).toBe(true);
	const silhouette = createTestTexture();
	const mask = {
		...createTestShadowMask(silhouette),
		padding: 2,
	};
	let angle = 270;
	let ambient = 0.05;
	let capacity = 1;
	let localFrame: createLightFieldFx.Frame = {
		...frame,
		sources: [
			0,
			2,
		].map((x, index) => ({
			ownerId: `lamp:${index}`,
			x,
			y: 0,
			falloff: "physical" as const,
			radius: 5,
			color: 0xffffff,
			intensity: 0.5,
			saturation: 1,
		})),
		casters: [
			0,
			2,
		].map((x, index) => ({
			key: mask,
			ownerId: `caster:${index}`,
			x,
			y: 0,
			imageAnchorX: 0.4,
			imageAnchorY: 0.85,
			imageTop: 0.15,
			alpha: 1,
			size: 512,
			primary: mask,
		})),
		lighting: {
			...frame.lighting,
			bodyKey: [
				angle,
			],
			sampleFn: () => ({
				...readAtmosphereLightingFn(undefined, 720),
				board: {
					color: 0xffffff,
					intensity: ambient,
				},
				shadowCapacity: capacity,
				bodies: [
					{
						angle,
						kind: "sun",
						strength: 0.25,
					},
				],
			}),
		},
	};
	const updateFn = () => {
		const before = render.mock.calls.length;
		Effect.runSync(owner.updateFx(localFrame));
		return render.mock.calls.length - before;
	};
	expect(updateFn()).toBe(3);

	expect(updateFn()).toBe(0);
	angle += 1;
	localFrame = {
		...localFrame,
		lighting: {
			...localFrame.lighting,
			bodyKey: [
				angle,
			],
		},
	};
	expect(updateFn()).toBe(1);

	// Exact source/receiver changes still invalidate cached fill even with a shared silhouette.
	localFrame = {
		...localFrame,
		sources: localFrame.sources.map((source) => ({
			...source,
			x: source.x + 0.1,
		})),
	};
	expect(updateFn()).toBe(2);

	const photometricVersion = owner.readSourceVersionFn();
	localFrame = {
		...localFrame,
		sources: localFrame.sources.map((source) => ({
			...source,
			color: 0xff0000,
		})),
	};
	expect(updateFn()).toBe(0);
	expect(owner.readSourceVersionFn()).toBe(photometricVersion + 1);
	localFrame = {
		...localFrame,
		sources: localFrame.sources.map((source, index) =>
			index === 0
				? {
						...source,
						saturation: 0.25,
					}
				: source,
		),
	};
	expect(updateFn()).toBe(0);
	expect(owner.readSourceVersionFn()).toBe(photometricVersion + 2);
	const photometryData: unknown = owner.sourceTexture.image.data;
	if (!(photometryData instanceof Float32Array)) throw new Error("Missing packed lamp data.");
	expect(photometryData[5]).toBe(0);
	expect(photometryData[7]).toBe(0.25);

	// Changing only the profile refreshes radiance and cached shadow fill, without moving sources.
	const profileVersion = owner.readSourceVersionFn();
	localFrame = {
		...localFrame,
		sources: localFrame.sources.map((source) => ({
			...source,
			falloff: "soft",
		})),
	};
	expect(updateFn()).toBe(2);
	expect(owner.readSourceVersionFn()).toBe(profileVersion + 1);
	const profileData: unknown = owner.sourceTexture.image.data;
	if (!(profileData instanceof Float32Array)) throw new Error("Missing packed lamp data.");
	expect(profileData[3]).toBe(2);
	expect(updateFn()).toBe(0);
	localFrame = {
		...localFrame,
		sources: localFrame.sources.map((source) => ({
			...source,
			falloff: "physical",
		})),
	};
	expect(updateFn()).toBe(2);

	localFrame = {
		...localFrame,
		casters: localFrame.casters.map((caster, index) =>
			index === 0
				? {
						...caster,
						x: 1,
					}
				: caster,
		),
	};
	expect(updateFn()).toBe(3);

	ambient = 0.2;
	capacity = 2;
	expect(updateFn()).toBe(2);

	localFrame = {
		...localFrame,
		casters: localFrame.casters.map((caster) => ({
			...caster,
			alpha: 0.5,
		})),
	};
	expect(updateFn()).toBe(3);

	const beforeEmpty = render.mock.calls.length;
	Effect.runSync(
		owner.updateFx({
			...localFrame,
			casters: [],
		}),
	);
	expect(render.mock.calls.length - beforeEmpty).toBe(1);
	Effect.runSync(
		owner.updateFx({
			...localFrame,
			casters: [],
			sources: localFrame.sources.map((source) => ({
				...source,
				intensity: source.intensity + 0.1,
			})),
		}),
	);
	expect(render.mock.calls.length - beforeEmpty).toBe(1);
	// Returning identical casters must rebuild masks rather than reuse the shared empty atlas.
	expect(updateFn()).toBe(3);

	for (const count of [
		255,
		256,
		4096,
	]) {
		const sources = Array.from(
			{
				length: count,
			},
			(_, index) => ({
				ownerId: `lamp:${index}`,
				x: 10,
				y: 10,
				falloff: "physical" as const,
				radius: 2,
				color: 0xffffff,
				intensity: 0.01,
				saturation: 1,
			}),
		);
		render.mockImplementation(() => {
			if (target !== null) {
				expect(target.width).toBeLessThanOrEqual(2048);
				expect(target.height).toBeLessThanOrEqual(2048);
			}
		});
		Effect.runSync(
			owner.updateFx({
				...frame,
				sources,
				casters: [
					{
						key: silhouette,
						ownerId: "caster",
						x: 0,
						y: 0,
						imageAnchorX: 0.5,
						imageAnchorY: 1,
						imageTop: 0,
						alpha: 1,
						size: 512,
						primary: createTestShadowMask(silhouette),
					},
				],
			}),
		);
	}
	silhouette.dispose();
	Effect.runSync(owner.captureFx);
	Effect.runSync(owner.closeFx);
	Effect.runSync(owner.closeFx);
	const calls = render.mock.calls.length;
	Effect.runSync(owner.captureFx);
	Effect.runSync(owner.updateFx(frame));
	expect(render).toHaveBeenCalledTimes(calls);
	expect(
		[
			...captures,
		].every((capture) => disposed.has(capture)),
	).toBe(true);
	ground.geometry.dispose();
});
