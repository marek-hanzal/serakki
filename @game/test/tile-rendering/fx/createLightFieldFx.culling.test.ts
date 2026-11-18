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

it("retains complete filtered shadow footprints across local culling and passive motion", () => {
	let target: RenderTarget | null = null;
	let rejectNext = false;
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
			if (rejectNext) {
				rejectNext = false;
				throw new Error("Rejected shadow submission");
			}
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
				ownerId: `lamp:${index}`,
				x: 0.5 + (index % 4),
				y: 0.5 + Math.floor(index / 4),
				falloff: "physical" as const,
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
						kind: "sun",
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
		let movingFrame: createLightFieldFx.Frame = {
			...frame,
			sources: [
				lamp,
				{
					...lamp,
					ownerId: "distant",
					x: 30,
					y: 30,
				},
			],
			casters: [
				caster,
			],
		};
		const moveFn = (x: number, y: number) => {
			submissions.length = 0;
			movingFrame = {
				...movingFrame,
				casters: [
					{
						...caster,
						x,
						y,
					},
				],
			};
			Effect.runSync(owner.updateFx(movingFrame));
			return [
				...submissions,
			];
		};
		expect(moveFn(4, 4)).toEqual([
			1,
			1,
			0,
		]);
		// The distant tile is retained, not cleared/redrawn beside this moving silhouette.
		expect(moveFn(4.1, 4)).toEqual([
			1,
			1,
		]);
		// Crossing the field clears the old local tile and populates the new one.
		expect(moveFn(30, 30)).toEqual([
			1,
			0,
			1,
		]);
		expect(moveFn(30.1, 30)).toEqual([
			1,
			1,
		]);
		expect(moveFn(40, 40)).toEqual([
			1,
			0,
		]);
		expect(moveFn(41, 41)).toEqual([
			1,
		]);
		rejectNext = true;
		expect(() => moveFn(4.1, 4)).toThrow("Rejected shadow submission");
		// A rejected submission may have changed atlas pixels; rebuild all tiles on retry.
		expect(moveFn(4.1, 4)).toEqual([
			1,
			1,
			0,
		]);
		const editedLightFrame = {
			...movingFrame,
			sources: movingFrame.sources.map((source, index) =>
				index === 1
					? {
							...source,
							x: source.x + 0.1,
						}
					: source,
			),
		};
		submissions.length = 0;
		rejectNext = true;
		expect(() => Effect.runSync(owner.updateFx(editedLightFrame))).toThrow(
			"Rejected shadow submission",
		);
		submissions.length = 0;
		Effect.runSync(owner.updateFx(editedLightFrame));
		// Rejection forces a full rebuild before selective reuse may resume.
		expect(submissions).toEqual([
			1,
			1,
			0,
		]);
		submissions.length = 0;
		Effect.runSync(owner.updateFx(editedLightFrame));
		expect(submissions).toEqual([]);
		Effect.runSync(owner.updateFx(movingFrame));
		expect(submissions).toEqual([
			0,
		]);
		submissions.length = 0;
		Effect.runSync(
			owner.updateFx({
				...movingFrame,
				sources: movingFrame.sources.map((source) => ({
					...source,
					radius: source.radius + 0.1,
				})),
			}),
		);
		// Source geometry still invalidates both local tiles, including empty coverage.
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
