// @vitest-environment jsdom
import { Effect } from "effect";
import { Mesh, MeshBasicMaterial } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import { createMaterialSceneFn } from "~test/game-scene/fx/createBoardLightingFx.materials.test/fixture";

const Uids = {
	translucency: 1014,
};

const field = vi.hoisted(() => ({
	frames: Array<createLightFieldFx.Frame>(),
}));
vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: vi.fn(() =>
		Effect.succeed({
			captureFx: Effect.void,
			updateFx: (frame: createLightFieldFx.Frame) =>
				Effect.sync(() => field.frames.push(frame)),
			closeFx: Effect.void,
		}),
	),
}));
vi.mock("~/tile-rendering/fx/createAtmosphereBloomFx", () => ({
	createAtmosphereBloomFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));

it("keeps flat Items illuminated beside advanced Items and while transmission is unavailable", async () => {
	const scene = await createMaterialSceneFn();
	const {
		base,
		advancedMaterial,
		receiverItem,
		advancedItem,
		receiver,
		advanced,
		primaryUpdate,
		advancedUpdate,
		sourceIndex,
		sourceUpdate,
		lighting,
		prepareFn,
	} = scene;
	try {
		prepareFn();
		expect(primaryUpdate.mock.lastCall?.[0].surface).toBeUndefined();
		expect(primaryUpdate.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(advancedUpdate.mock.lastCall?.[0].surface).toBeDefined();
		expect(advancedUpdate.mock.lastCall?.[0].surface?.sourceIndex).toBe(sourceIndex.frame);
		expect(vi.mocked(createLightFieldFx).mock.lastCall?.[0].sourceIndex).toBe(
			sourceIndex.frame,
		);
		expect(sourceUpdate).toHaveBeenCalledOnce();
		// Celestial keys must reach RMS-only faces too, along the elevated Material arc, independently of the ground-shadow azimuth.
		const readCelestialKeyFn = (time: number) => {
			Effect.runSync(lighting.setStaticTimeFx(time));
			prepareFn();
			const key = advancedUpdate.mock.lastCall?.[0].surface?.celestialLight;
			if (key === undefined) throw new Error("Missing celestial Material keys.");
			return key;
		};
		expect(readCelestialKeyFn(420)[0]).toBeLessThan(0);
		const noonKey = readCelestialKeyFn(720);
		expect(noonKey[0]).toBeCloseTo(0);
		expect(noonKey[1]).toBeGreaterThan(0);
		expect(noonKey[2]).toBeGreaterThan(0);
		// Noon is 80° above the Board and tilted toward the camera, in its exact billboard basis.
		expect(noonKey[1] / noonKey[3]).toBeCloseTo(Math.sin((50 * Math.PI) / 180));
		expect(noonKey[2] / noonKey[3]).toBeCloseTo(Math.cos((50 * Math.PI) / 180));
		expect(noonKey[3]).toBeGreaterThan(0);
		expect(noonKey[7]).toBe(0);
		expect(readCelestialKeyFn(1020)[0]).toBeGreaterThan(0);
		const duskKey = readCelestialKeyFn(1080);
		expect(duskKey[0]).toBeGreaterThan(0);
		expect(duskKey[4]).toBeLessThan(0);
		expect(duskKey[3]).toBeCloseTo(duskKey[7]);
		const midnightKey = readCelestialKeyFn(0);
		expect(midnightKey[3]).toBe(0);
		expect(midnightKey[7]).toBeGreaterThan(0);
		Effect.runSync(lighting.setStaticTimeFx(720));
		prepareFn();
		const uploadsBeforeDisable = sourceUpdate.mock.calls.length;

		const disabled = {
			...advancedItem,
			material: {
				...advancedMaterial,
				definition: {
					...advancedMaterial.definition,
					translucency: {
						artworkUid: Uids.translucency,
						thicknessArtworkUid: 701,
						strength: 1,
						density: 1,
						radius: 0,
					},
				},
			},
		};
		advanced.updateFn(disabled, 512);
		await vi.waitFor(() => expect(advanced.actor.currentVisual.item).toBe(disabled));
		const disabledPrimary = vi
			.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		const disabledAdvanced = vi
			.spyOn(advanced.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(disabledPrimary.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledAdvanced.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledAdvanced.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(sourceUpdate).toHaveBeenCalledTimes(uploadsBeforeDisable);

		const enabled = {
			...receiverItem,
			material: {
				...base.material,
				definition: {
					...receiverItem.material.definition,
					specular: {
						factor: 1,
					},
				},
			},
		};
		receiver.updateFn(enabled, 512);
		await vi.waitFor(() => expect(receiver.actor.currentVisual.item).toBe(enabled));
		const enabledPrimary = vi
			.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		const flatAdvanced = vi
			.spyOn(advanced.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(enabledPrimary.mock.lastCall?.[0].surface).toBeDefined();
		expect(enabledPrimary.mock.lastCall?.[0].surface?.sourceIndex).toBe(sourceIndex.frame);
		expect(flatAdvanced.mock.lastCall?.[0].surface).toBeUndefined();
		expect(flatAdvanced.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		const visual = receiver.actor.currentVisual;
		visual.primaryGlowTexture = visual.shadowMask?.texture;
		visual.primaryGlowBloom = visual.shadowMask?.texture;
		const glowMeshes = visual.container.children.filter(
			(mesh) => mesh.name === "MaterialGlow" || mesh.name === "MaterialGlowBloom",
		);
		expect(glowMeshes).toHaveLength(2);
		const expectUnclippedGlowFn = () => {
			for (const mesh of glowMeshes) {
				if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshBasicMaterial))
					throw new Error("Missing Glow material.");
				expect(mesh.visible).toBe(true);
				expect(mesh.material.stencilWrite).toBe(false);
				const ratio = mesh.name === "MaterialGlow" ? 2.5 : 3.5;
				expect(mesh.scale.x).toBeCloseTo(visual.primary.scale.x * ratio);
				expect(mesh.scale.y).toBeCloseTo(visual.primary.scale.y * ratio);
				// Enlarging the canvas must retain the authored center and tile-based offset, even while held.
				expect(mesh.position.x).toBeCloseTo(visual.primary.position.x + visual.size * 0.5);
				expect(mesh.position.y).toBeCloseTo(
					visual.primary.position.y + visual.primary.scale.y / 2 - visual.size * 0.25,
				);
			}
		};
		prepareFn();
		expectUnclippedGlowFn();
		const frontMask = advanced.actor.currentVisual.opticalOcclusion;
		expect(visual.opticalOcclusion.visible).toBe(true);
		expect(frontMask.visible).toBe(true);
		for (const mesh of glowMeshes)
			expect(frontMask.renderOrder).toBeGreaterThan(mesh.renderOrder);
		// Hover transforms follow the same silhouette without raising this actor above its neighbour.
		advanced.actor.hoverLayer.scale.setScalar(1.05);
		prepareFn();
		expect(frontMask.visible).toBe(true);
		expect(frontMask.scale).toEqual(advanced.actor.currentVisual.primary.scale);
		for (const mesh of glowMeshes)
			expect(frontMask.renderOrder).toBeGreaterThan(mesh.renderOrder);
		advanced.actor.hoverLayer.scale.setScalar(1);
		// Canonical movement reverses which complete optical sequence must be covered.
		receiver.actor.container.position.x = 1024;
		prepareFn();
		expect(visual.opticalOcclusion.renderOrder).toBeGreaterThan(frontMask.renderOrder + 5);
		receiver.actor.container.position.x = 0;
		prepareFn();
		const readReceiverCasterFn = () =>
			field.frames
				.at(-1)
				?.casters.find((caster) => caster.ownerId === receiver.actor.instanceId);
		expect(readReceiverCasterFn()?.alpha).toBe(1);
		receiver.actor.container.position.z = receiver.actor.size * 0.25;
		prepareFn();
		expect(readReceiverCasterFn()?.alpha).toBe(0.5);
		expectUnclippedGlowFn();
		expect(visual.opticalOcclusion.visible).toBe(true);
		expect(visual.opticalOcclusion.material.map).toBe(visual.primary.material.map);
		expect(visual.opticalOcclusion.renderOrder).toBe(visual.primary.renderOrder);
		expect(receiver.actor.currentVisual.primary.layers.isEnabled(2)).toBe(true);
		expect(receiver.actor.currentVisual.primary.material.depthTest).toBe(false);
		const raisedOrder = receiver.actor.currentVisual.primary.renderOrder;
		expect(raisedOrder).toBeGreaterThan(advanced.actor.progressBar.renderOrder);
		advanced.actor.container.position.copy(receiver.actor.container.position);
		advanced.actor.container.position.z = receiver.actor.size * 0.25;
		receiver.actor.container.position.z = receiver.actor.size * 0.825;
		prepareFn();
		expect(readReceiverCasterFn()).toBeUndefined();
		// Another hopping face's complete optical sequence precedes this nearer silhouette.
		expect(visual.opticalOcclusion.renderOrder).toBeGreaterThan(
			advanced.actor.currentVisual.primary.renderOrder + 5,
		);
		expect(advanced.actor.currentVisual.primaryOcclusion.renderOrder).toBe(-1);
		expectUnclippedGlowFn();
		expect(receiver.actor.currentVisual.primaryOcclusion.visible).toBe(false);
		receiver.actor.dragging = true;
		prepareFn();
		expectUnclippedGlowFn();
		expect(receiver.actor.currentVisual.primary.layers.isEnabled(2)).toBe(true);
		expect(receiver.actor.currentVisual.primary.material.depthTest).toBe(false);
		expect(receiver.actor.currentVisual.primary.renderOrder).toBeGreaterThan(
			advanced.actor.progressBar.renderOrder,
		);
		receiver.actor.dragging = false;
		receiver.actor.container.position.z = 0;
		prepareFn();
		expectUnclippedGlowFn();
		expect(visual.opticalOcclusion.visible).toBe(true);
		expect(readReceiverCasterFn()?.alpha).toBe(1);
		expect(receiver.actor.currentVisual.primary.layers.isEnabled(0)).toBe(true);
		expect(receiver.actor.currentVisual.primary.material.depthTest).toBe(true);
		expect(visual.opticalOcclusion.renderOrder).toBeLessThan(frontMask.renderOrder);
	} finally {
		scene.closeFn();
	}
});
