// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { Text, Texture } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn } from "./TileActorUpdates.test/fixture";
import { readArtworkShadowLightingFn } from "~/tile-rendering/fn/readArtworkShadowLightingFn";
import { updateActorShadowsFx } from "~/tile-rendering/fx/updateActorShadowsFx";
import { palette } from "./TileActorUpdates.test/fixture";

beforeEach(() => {
	// jsdom has no Canvas text metrics; retain the real Pixi layout/update boundary.
	vi.spyOn(Text.prototype, "width", "get").mockReturnValue(36);
	vi.spyOn(Text.prototype, "height", "get").mockReturnValue(20);
});

it("preserves pending artwork and live action cursor feedback through actor updates", async () => {
	const item = createItemFn(0.8);
	const ready = Effect.runSync(Deferred.make<Texture>());
	const completions: Array<() => void> = [];
	const { actor, shadowLayer, updateFn } = createHarnessFn(
		item,
		(completeFn) => completions.push(completeFn),
		(url) =>
			url === "resource:pending" ? Deferred.await(ready) : Effect.succeed(Texture.WHITE),
	);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	const outgoing = actor.currentVisual;
	const attachedAtBufferDisposal: number[] = [];
	const observeDisposalFn = (visual: typeof outgoing) => {
		const shadows = [
			visual.primaryShadow,
			visual.compositeShadow,
			visual.primaryNightShadow,
			visual.compositeNightShadow,
		];
		for (const shadow of shadows) {
			shadow.geometry.on("destroy", () => {
				attachedAtBufferDisposal.push(
					shadows.filter((candidate) => candidate.parentRenderLayer === shadowLayer)
						.length,
				);
			});
		}
	};
	observeDisposalFn(outgoing);
	const lighting = readArtworkShadowLightingFn(405, palette);
	Effect.runSync(updateActorShadowsFx(actor, 1, lighting));
	expect(lighting.day.alpha).toBeGreaterThan(0);
	expect(lighting.night.alpha).toBeGreaterThan(0);
	expect(lighting.day.offset * lighting.night.offset).toBeLessThan(0);
	expect(lighting.day.color).not.toBe(lighting.night.color);
	const destroyShadowGeometry = vi.spyOn(outgoing.primaryShadow.geometry, "destroy");
	expect(outgoing.primaryShadow.parentRenderLayer).toBe(shadowLayer);
	const pendingItem = {
		...item,
		revision: "pending",
		sourceUrl: "resource:pending",
	};
	updateFn(pendingItem, 100);
	const incoming = actor.pendingVisual;
	if (incoming === null) throw new Error("Missing pending face");
	const latest = {
		...pendingItem,
		running: true,
	};
	updateFn(latest, 200);
	expect(actor.pendingVisual).toBe(incoming);
	expect(incoming.item).toBe(latest);
	expect(incoming.shadowLighting).toBe(lighting);
	expect(incoming.shadowLift).toBe(1);
	expect(completions).toHaveLength(0);
	Effect.runSync(Deferred.succeed(ready, Texture.WHITE));
	await vi.waitFor(() => expect(actor.currentVisual).toBe(incoming));
	expect(incoming.primaryShadow.parentRenderLayer).toBe(shadowLayer);
	expect(incoming.primaryNightShadow.parentRenderLayer).toBe(shadowLayer);
	expect(incoming.primaryNightShadow.texture).toBe(incoming.primaryShadow.texture);
	expect(incoming.primaryShadow.alpha).toBe(lighting.day.alpha);
	expect(incoming.primaryNightShadow.alpha).toBe(lighting.night.alpha);
	expect(actor.pendingVisual).toBeNull();
	updateFn(latest, 300);
	for (const shadow of [
		incoming.primaryShadow,
		incoming.primaryNightShadow,
	]) {
		const positions = shadow.geometry.getBuffer("aPosition").data;
		expect(Array.from(positions.slice(-4))).toEqual([
			0,
			240,
			240,
			240,
		]);
	}
	expect(completions).toHaveLength(1);
	expect(outgoing.container.destroyed).toBe(false);
	completions[0]?.();
	expect(outgoing.container.destroyed).toBe(true);
	expect(outgoing.primaryShadow.destroyed).toBe(true);
	expect(outgoing.primaryNightShadow.destroyed).toBe(true);
	expect(destroyShadowGeometry).toHaveBeenCalledExactlyOnceWith(true);
	expect(outgoing.primaryShadow.parentRenderLayer).toBeNull();
	expect(attachedAtBufferDisposal).toEqual([
		0,
		0,
		0,
		0,
	]);
	observeDisposalFn(incoming);
	const direct = {
		...latest,
		ui: "direct" as const,
		running: false,
		primaryAction: {
			kind: "enqueue-default-line" as const,
			lineUid: "line:enter",
			canEnqueue: true,
			queue: {
				available: true,
				capacity: 1,
				used: 0,
			},
		},
	};
	updateFn(direct, 300);
	expect(actor.container.cursor).toBe("pointer");
	updateFn(
		{
			...direct,
			primaryAction: {
				...direct.primaryAction,
				canEnqueue: false,
			},
		},
		300,
	);
	expect(actor.container.cursor).toBe("grab");
	updateFn(
		{
			...direct,
			primaryAction: {
				kind: "none",
			},
		},
		300,
	);
	expect(actor.container.cursor).toBe("grab");
	updateFn(
		{
			...direct,
			running: true,
		},
		300,
	);
	expect(actor.container.cursor).toBe("progress");
	actor.dragging = true;
	actor.container.cursor = "grabbing";
	updateFn(direct, 300);
	expect(actor.container.cursor).toBe("grabbing");
	Effect.runSync(destroyTileActorFx(actor));
	expect(attachedAtBufferDisposal).toEqual([
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
	]);
	expect(incoming.primaryShadow.destroyed).toBe(true);
	expect(incoming.primaryNightShadow.destroyed).toBe(true);
	expect(incoming.primaryShadow.parentRenderLayer).toBeNull();
	expect(Texture.WHITE.destroyed).toBe(false);
});
