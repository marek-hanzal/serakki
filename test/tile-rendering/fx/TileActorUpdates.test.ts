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

it("preserves pending artwork and live action cursor feedback through actor updates", async () => {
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
});
