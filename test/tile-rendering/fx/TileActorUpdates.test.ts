// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { Text, Texture } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn, palette } from "./TileActorUpdates.test/fixture";

beforeEach(() => {
	// jsdom has no Canvas text metrics; retain the real Pixi layout/update boundary.
	vi.spyOn(Text.prototype, "width", "get").mockReturnValue(36);
	vi.spyOn(Text.prototype, "height", "get").mockReturnValue(20);
});

it("refreshes canonical metadata without mutating an unchanged rendered actor or held pose", async () => {
	const item = {
		...createItemFn(0.8),
		badgeCount: 100,
		progressRatio: 0.4,
	};
	const { actor, invalidateFn, updateFn } = createHarnessFn(item);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	updateFn(item, 100);
	const geometrySpies = [
		actor.lifecycleLayer,
		actor.hoverLayer,
		actor.visualLayer,
	].flatMap((layer) => [
		vi.spyOn(layer.position, "set"),
		vi.spyOn(layer.pivot, "set"),
	]);
	const badgeClear = vi.spyOn(actor.currentVisual.badgeBackground, "clear");
	const progressClear = vi.spyOn(actor.progressBar, "clear");
	const hitArea = actor.container.hitArea;
	invalidateFn.mockClear();
	const nextItem = {
		...item,
		badgeCount: 101,
		revision: "new-metadata",
		primaryAction: {
			kind: "none" as const,
		},
		running: true,
		location: {
			...item.location,
			space: 3,
		},
	};
	updateFn(nextItem, 100);
	expect(actor.item).toBe(nextItem);
	expect(actor.currentVisual.item).toBe(nextItem);
	expect(actor.container.cursor).toBe("progress");
	expect(actor.currentVisual.badge.text).toBe("x99+");
	expect(actor.container.hitArea).toBe(hitArea);
	for (const spy of geometrySpies) expect(spy).not.toHaveBeenCalled();
	expect(badgeClear).not.toHaveBeenCalled();
	expect(progressClear).not.toHaveBeenCalled();
	expect(invalidateFn).not.toHaveBeenCalled();

	actor.dragging = true;
	actor.container.cursor = "grabbing";
	actor.container.position.set(43, 29);
	actor.container.pivot.set(7, 11);
	updateFn(
		{
			...nextItem,
			running: false,
		},
		100,
	);
	expect(actor.container.cursor).toBe("grabbing");
	expect(actor.container.position).toMatchObject({
		x: 43,
		y: 29,
	});
	expect(actor.container.pivot).toMatchObject({
		x: 7,
		y: 11,
	});
	updateFn(
		{
			...nextItem,
			artworkScale: 0.5,
			badgeCount: 3,
		},
		100,
	);
	expect(actor.currentVisual.primary.width).toBe(50);
	expect(actor.currentVisual.badge.text).toBe("x3");
	expect(badgeClear).toHaveBeenCalledTimes(1);
	for (const spy of geometrySpies) expect(spy).not.toHaveBeenCalled();
	Effect.runSync(destroyTileActorFx(actor));
});

it("redraws progress from its own applied values despite canonical metadata already being replaced", async () => {
	const item = {
		...createItemFn(0.8),
		progressRatio: 0.25,
	};
	const { actor, invalidateFn, updateFn } = createHarnessFn(item);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	updateFn(item, 100);
	const rect = vi.spyOn(actor.progressBar, "roundRect");
	const fill = vi.spyOn(actor.progressBar, "fill");
	const nextItem = {
		...item,
		progressRatio: 0.75,
	};
	updateFn(nextItem, 100);
	expect(rect.mock.lastCall?.[2]).toBeCloseTo(54);
	expect(actor.progressBar.visible).toBe(true);
	const nextPalette = {
		...palette,
		accent: 0x112233,
	};
	updateFn(nextItem, 100, nextPalette);
	expect(fill).toHaveBeenLastCalledWith({
		alpha: 0.96,
		color: nextPalette.accent,
	});
	updateFn(
		{
			...nextItem,
			progressRatio: undefined,
		},
		100,
		nextPalette,
	);
	expect(actor.progressBar.visible).toBe(false);
	invalidateFn.mockClear();
	rect.mockClear();
	updateFn(
		{
			...nextItem,
			progressRatio: undefined,
		},
		100,
		nextPalette,
	);
	expect(rect).not.toHaveBeenCalled();
	expect(invalidateFn).not.toHaveBeenCalled();
	Effect.runSync(destroyTileActorFx(actor));
});

it("keeps pending and outgoing faces laid out through palette/resize without suppressing readiness or crossfade", async () => {
	const item = {
		...createItemFn(0.8),
		badgeCount: 12,
		effect: {
			sourceUrl: "resource:light",
			color: "#FFD48A",
			scale: 1.5,
			intensity: 0.6,
			offsetX: 0,
			offsetY: 0,
			blend: "screen" as const,
		},
	};
	const ready = Effect.runSync(Deferred.make<Texture>());
	const completions: Array<() => void> = [];
	const { actor, updateFn } = createHarnessFn(
		item,
		(completeFn) => completions.push(completeFn),
		(url) =>
			url === "resource:pending" ? Deferred.await(ready) : Effect.succeed(Texture.WHITE),
	);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	updateFn(item, 100);
	const outgoing = actor.currentVisual;
	const pendingItem = {
		...item,
		artworkScale: 0.5,
		badgeCount: 9,
		progressRatio: 0.25,
		revision: "pending",
		sourceUrl: "resource:pending",
	};
	updateFn(pendingItem, 100);
	const incoming = actor.pendingVisual;
	expect(incoming).not.toBeNull();
	if (incoming === null) throw new Error("Missing pending face");
	const progressRect = vi.spyOn(actor.progressBar, "roundRect");
	const latest = {
		...pendingItem,
		progressRatio: 0.75,
		running: true,
	};
	updateFn(latest, 100);
	expect(actor.pendingVisual).toBe(incoming);
	expect(incoming.item).toBe(latest);
	expect(actor.item).toBe(latest);
	expect(progressRect.mock.lastCall?.[2]).toBeCloseTo(33.75);
	expect(completions).toHaveLength(0);

	const nextPalette = {
		...palette,
		overlay: 0x123456,
		overlayForeground: 0xabcdef,
	};
	const outgoingFill = vi.spyOn(outgoing.badgeBackground, "fill");
	const incomingFill = vi.spyOn(incoming.badgeBackground, "fill");
	updateFn(latest, 200, nextPalette);
	expect(outgoing.primary.width).toBe(160);
	expect(incoming.primary.width).toBe(100);
	expect(incoming.effectSprite?.position).toMatchObject({
		x: 100,
		y: 100,
	});
	expect(incoming.effectSprite?.width).toBe(300);
	for (const visual of [
		outgoing,
		incoming,
	]) {
		expect(visual.badge.style.fill).toBe(nextPalette.overlayForeground);
	}
	for (const fill of [
		outgoingFill,
		incomingFill,
	]) {
		expect(fill).toHaveBeenLastCalledWith({
			alpha: 0.86,
			color: nextPalette.overlay,
		});
	}
	Effect.runSync(Deferred.succeed(ready, Texture.WHITE));
	await vi.waitFor(() => expect(actor.currentVisual).toBe(incoming));
	expect(actor.pendingVisual).toBeNull();
	expect(incoming.primary.width).toBe(100);
	expect(completions).toHaveLength(1);
	outgoing.container.alpha = 0.4;
	incoming.container.alpha = 0.6;
	// Mutating the same palette object must still compare copied color scalars.
	nextPalette.overlay = 0x654321;
	nextPalette.overlayForeground = 0xfedcba;
	updateFn(latest, 300, nextPalette);
	expect(outgoing.primary.width).toBe(240);
	expect(incoming.primary.width).toBe(150);
	expect(incoming.effectSprite?.width).toBe(450);
	expect(outgoing.container.alpha).toBe(0.4);
	expect(incoming.container.alpha).toBe(0.6);
	for (const visual of [
		outgoing,
		incoming,
	]) {
		expect(visual.badge.style.fill).toBe(nextPalette.overlayForeground);
	}
	expect(outgoing.container.destroyed).toBe(false);
	completions[0]?.();
	expect(outgoing.container.destroyed).toBe(true);
	Effect.runSync(destroyTileActorFx(actor));
});
