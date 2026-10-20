// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { Text, Texture } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn } from "./TileActorUpdates.test/fixture";

beforeEach(() => {
	// jsdom has no Canvas text metrics; retain the real Pixi layout/update boundary.
	vi.spyOn(Text.prototype, "width", "get").mockReturnValue(36);
	vi.spyOn(Text.prototype, "height", "get").mockReturnValue(20);
});

it("refreshes canonical metadata without mutating an unchanged rendered actor or held pose", async () => {
	const item = createItemFn(0.8);
	const { actor, updateFn } = createHarnessFn(item);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	const nextItem = {
		...item,
		revision: "new-metadata",
		running: true,
		location: {
			...item.location,
			space: 3,
		},
	};
	updateFn(nextItem, 100);
	expect(actor.item).toBe(nextItem);
	expect(actor.currentVisual.item).toBe(nextItem);
	actor.dragging = true;
	actor.container.position.set(43, 29);
	actor.container.pivot.set(7, 11);
	updateFn(
		{
			...nextItem,
			running: false,
		},
		100,
	);
	expect(actor.container.position).toMatchObject({
		x: 43,
		y: 29,
	});
	expect(actor.container.pivot).toMatchObject({
		x: 7,
		y: 11,
	});
	Effect.runSync(destroyTileActorFx(actor));
});

it("preserves a pending face through metadata and resize until readiness and crossfade settle", async () => {
	const item = createItemFn(0.8);
	const ready = Effect.runSync(Deferred.make<Texture>());
	const completions: Array<() => void> = [];
	const { actor, updateFn } = createHarnessFn(
		item,
		(completeFn) => completions.push(completeFn),
		(url) =>
			url === "resource:pending" ? Deferred.await(ready) : Effect.succeed(Texture.WHITE),
	);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	const outgoing = actor.currentVisual;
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
	expect(completions).toHaveLength(0);
	Effect.runSync(Deferred.succeed(ready, Texture.WHITE));
	await vi.waitFor(() => expect(actor.currentVisual).toBe(incoming));
	expect(actor.pendingVisual).toBeNull();
	updateFn(latest, 300);
	expect(completions).toHaveLength(1);
	expect(outgoing.container.destroyed).toBe(false);
	completions[0]?.();
	expect(outgoing.container.destroyed).toBe(true);
	Effect.runSync(destroyTileActorFx(actor));
});
