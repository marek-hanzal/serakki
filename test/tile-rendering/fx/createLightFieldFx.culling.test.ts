import { Effect } from "effect";
import {
	BufferGeometry,
	Mesh,
	MeshBasicNodeMaterial,
	type Object3D,
	type RenderTarget,
} from "three/webgpu";
import { expect, it } from "vitest";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import {
	createTestShadowMask,
	createTestTexture,
} from "~test/tile-rendering/support/createTestTexture";

it("culls distant local-mask geometry but keeps the complete filtered shadow footprint", () => {
	let target: RenderTarget | null = null;
	const submissions: number[] = [];
	const renderer = {
		autoClear: false,
		getRenderTarget: () => target,
		setRenderTarget: (next: RenderTarget | null) => {
			target = next;
		},
		render: (scene: Object3D) => {
			// Each mask pass retains one opaque clearing quad in addition to its casters.
			submissions.push(scene.children.filter(({ visible }) => visible).length - 1);
		},
	};
	const application = {
		renderer,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only native GPU submission is replaced; the public mask owner and its mesh geometry are real.
	} as unknown as SceneApplication;
	const ground = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial());
	const owner = Effect.runSync(
		createLightFieldFx({
			application,
			ground,
		}),
	);
	const texture = createTestTexture();
	const primary = createTestShadowMask(texture);
	const caster: createLightFieldFx.Caster = {
		key: primary,
		ownerId: "caster",
		x: 40,
		y: 40,
		size: 512,
		imageAnchorX: 0.5,
		imageAnchorY: 0.5,
		imageTop: 0,
		alpha: 1,
		primary,
	};
	const frame: createLightFieldFx.Frame = {
		cellSize: 512,
		board: {
			x: 0,
			y: 0,
			width: 64 * 512,
			height: 64 * 512,
		},
		sources: Array.from(
			{
				length: 16,
			},
			(_, index) => ({
				id: `lamp:${index}`,
				ownerId: `lamp:${index}`,
				x: 0.5 + (index % 4),
				y: 0.5 + Math.floor(index / 4),
				radius: 1,
				color: 0xffffff,
				intensity: 0.5,
				saturation: 1,
			}),
		),
		casters: Array.from(
			{
				length: 400,
			},
			(_, index) => ({
				...caster,
				ownerId: `caster:${index}`,
				x: 40 + (index % 20),
				y: 40 + Math.floor(index / 20),
			}),
		),
		lighting: {
			ground: new Float32Array(8),
			size: 1,
			bodyKey: [],
			policyKey: [],
			sampleFn: () => ({
				...readAtmosphereLightingFn(undefined, 720),
				board: {
					color: 0,
					intensity: 0,
				},
				shadowCapacity: 1,
				bodies: [
					{
						angle: 270,
						strength: 0.5,
					},
				],
			}),
		},
	};
	try {
		Effect.runSync(owner.updateFx(frame));
		expect(submissions[0]).toBe(400);
		expect(submissions.slice(1)).toEqual(Array(16).fill(0));
		Effect.runSync(owner.updateFx(frame));
		expect(submissions).toHaveLength(17);
		const lamp = {
			...frame.sources[0]!,
			x: 4,
			y: 4,
		};
		for (const candidate of [
			{
				...caster,
				x: 5.2,
				y: 4,
			},
			{
				...caster,
				x: 7,
				y: 4,
				size: 1536,
			},
			{
				...caster,
				x: 6.5,
				y: 4,
				imageAnchorX: 0.95,
				imageAnchorY: 0.95,
			},
			{
				...caster,
				x: 8,
				y: 4,
				offset: {
					x: -250,
					y: 0,
				},
			},
			{
				...caster,
				x: 8,
				y: 4,
				primary: {
					...primary,
					padding: 24,
				},
			},
			// Its quad is just outside the disk, but an atlas texel can still filter inward.
			{
				...caster,
				x: 5.925,
				y: 4.29,
			},
		]) {
			submissions.length = 0;
			Effect.runSync(
				owner.updateFx({
					...frame,
					sources: [
						lamp,
					],
					casters: [
						candidate,
					],
				}),
			);
			expect(submissions).toEqual([
				1,
				1,
			]);
		}
		submissions.length = 0;
		Effect.runSync(
			owner.updateFx({
				...frame,
				sources: [
					lamp,
				],
				casters: [
					caster,
				],
			}),
		);
		expect(submissions).toEqual([
			1,
			0,
		]);
		expect(target).toBeNull();
		expect(renderer.autoClear).toBe(false);
	} finally {
		Effect.runSync(owner.closeFx);
		ground.geometry.dispose();
		texture.dispose();
	}
});
