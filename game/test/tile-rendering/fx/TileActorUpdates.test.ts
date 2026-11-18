// @vitest-environment jsdom
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Deferred, Effect } from "effect";
import { Mesh, MeshBasicMaterial, Quaternion, type Texture } from "three/webgpu";
import {
	createTestTexture,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
import { expect, it, vi } from "vitest";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { prepareTileActorFrameFx } from "~/tile-rendering/fx/prepareTileActorFrameFx";
import { createHarnessFn, createItemFn } from "./TileActorUpdates.test/fixture";
const Uids = {
	transformed: 1032,
};

const MaterialUids = {
	resourcePendingMaterial: 301,
	resourcePendingArtwork: 302,
};

const whiteTexture = createTestTexture();

it("hides the retained outgoing halo at zero alpha before retiring the face", async () => {
	const item = createItemFn(0.8);
	const ready = Effect.runSync(Deferred.make<Texture>());
	const completions: Array<() => void> = [];
	const { actor, updateFn } = createHarnessFn(
		item,
		(completeFn) => completions.push(completeFn),
		(url) =>
			url === "resource:pending" ? Deferred.await(ready) : Effect.succeed(whiteTexture),
	);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	const outgoing = actor.currentVisual;
	const billboardQuaternion = new Quaternion();
	const prepareFn = () =>
		Effect.runSync(
			prepareTileActorFrameFx({
				actor,
				billboardQuaternion,
				shadows: true,
			}),
		);
	const readVisibleMeshesFn = () => {
		const meshes: Mesh[] = [];
		actor.container.traverseVisible((object) => {
			if (object instanceof Mesh) meshes.push(object);
		});
		return meshes;
	};
	updateFn(item, 100);
	outgoing.opacity = 0.5;
	prepareFn();
	Effect.runSync(
		outgoing.primaryLighting.updateFx({
			ambient: {
				color: 0xffffff,
				intensity: 1,
			},
			local: {
				red: 0,
				green: 0,
				blue: 0,
			},
			maxBrightness: 1,
			saturation: 1,
			material: {
				...item.material.definition,
				emissive: {
					color: "#FFFFFF",
					intensity: 1,
					bloom: {
						intensity: 1,
						radius: 0.5,
					},
				},
			},
			bloom: whiteTexture,
		}),
	);
	const halo = readVisibleMeshesFn().find(
		(mesh) =>
			mesh.parent === outgoing.container &&
			mesh !== outgoing.opticalOcclusion &&
			mesh.layers.isEnabled(1),
	);
	if (!(halo?.material instanceof MeshBasicMaterial)) throw new Error("Missing outgoing halo.");
	expect(halo.material.opacity).toBe(0.5);
	const masksRetiredAtRelease: boolean[] = [];
	const observeReleaseFn = (visual: typeof outgoing) => {
		const releaseFn = visual.releaseTexturesFn;
		vi.spyOn(visual, "releaseTexturesFn").mockImplementation(() => {
			masksRetiredAtRelease.push(visual.primaryOcclusion.parent === null);
			releaseFn();
		});
	};
	observeReleaseFn(outgoing);
	const pendingItem = {
		...item,
		material: createTestArtworkMaterial({
			materialUid: MaterialUids.resourcePendingMaterial,
			artworkUid: MaterialUids.resourcePendingArtwork,
			albedo: "resource:pending",
		}),
	};
	updateFn(pendingItem, 100);
	const incoming = actor.pendingVisual;
	if (incoming === null) throw new Error("Missing pending face");
	const latest = {
		...pendingItem,
		itemUid: Uids.transformed,
		running: true,
	};
	updateFn(latest, 200);
	expect(actor.pendingVisual).toBe(incoming);
	expect(incoming.item).toBe(latest);
	expect(completions).toHaveLength(0);
	prepareFn();
	expect(readVisibleMeshesFn()).not.toContain(incoming.primary);
	Effect.runSync(Deferred.succeed(ready, whiteTexture));
	await vi.waitFor(() => expect(actor.currentVisual).toBe(incoming));
	expect(incoming.shadowMask?.texture).toBeDefined();
	expect(actor.pendingVisual).toBeNull();
	updateFn(latest, 300);
	expect(completions).toHaveLength(1);
	incoming.opacity = 1;
	outgoing.opacity = 0;
	prepareFn();
	expect(outgoing.closed).toBe(false);
	const visibleMeshes = readVisibleMeshesFn();
	expect(visibleMeshes).not.toContain(halo);
	expect(visibleMeshes).toContain(incoming.primary);
	completions[0]?.();
	expect(outgoing.closed).toBe(true);
	expect(masksRetiredAtRelease).toEqual([
		true,
	]);
	observeReleaseFn(incoming);
	Effect.runSync(destroyTileActorFx(actor));
	expect(masksRetiredAtRelease).toEqual([
		true,
		true,
	]);
	expect(isTestTextureDisposed(whiteTexture)).toBe(false);
});
