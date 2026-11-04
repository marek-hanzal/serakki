import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { Mesh, type Texture } from "three/webgpu";
import {
	createTestTexture,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
const whiteTexture = createTestTexture();
import { expect, it, vi } from "vitest";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn } from "./TileActorUpdates.test/fixture";

it("preserves pending artwork and live action cursor feedback through actor updates", async () => {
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
		}),
	);
	expect(outgoing.primary.material.colorNode).toBeDefined();
	expect(
		outgoing.container.children.some((child) => child instanceof Mesh && child.visible),
	).toBe(true);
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
		material: createTestArtworkMaterial("resource:pending"),
	};
	updateFn(pendingItem, 100);
	const incoming = actor.pendingVisual;
	if (incoming === null) throw new Error("Missing pending face");
	const latest = {
		...pendingItem,
		itemUid: "transformed",
		running: true,
	};
	updateFn(latest, 200);
	expect(actor.pendingVisual).toBe(incoming);
	expect(incoming.item).toBe(latest);
	expect(completions).toHaveLength(0);
	Effect.runSync(Deferred.succeed(ready, whiteTexture));
	await vi.waitFor(() => expect(actor.currentVisual).toBe(incoming));
	expect(incoming.shadowMask?.texture).toBeDefined();
	expect(actor.pendingVisual).toBeNull();
	updateFn(latest, 300);
	expect(completions).toHaveLength(1);
	expect(outgoing.closed).toBe(false);
	completions[0]?.();
	expect(outgoing.closed).toBe(true);
	expect(masksRetiredAtRelease).toEqual([
		true,
	]);
	observeReleaseFn(incoming);
	const direct = {
		...latest,
		running: false,
		shortcutAvailable: true,
	};
	updateFn(direct, 300);
	expect(actor.cursor).toBe("pointer");
	updateFn(
		{
			...direct,
			shortcutAvailable: false,
		},
		300,
	);
	expect(actor.cursor).toBe("grab");
	updateFn(
		{
			...direct,
			shortcutAvailable: false,
		},
		300,
	);
	expect(actor.cursor).toBe("grab");
	updateFn(
		{
			...direct,
			running: true,
		},
		300,
	);
	expect(actor.cursor).toBe("progress");
	actor.dragging = true;
	actor.cursor = "grabbing";
	updateFn(direct, 300);
	expect(actor.cursor).toBe("grabbing");
	Effect.runSync(destroyTileActorFx(actor));
	expect(masksRetiredAtRelease).toEqual([
		true,
		true,
	]);
	expect(isTestTextureDisposed(whiteTexture)).toBe(false);
});
