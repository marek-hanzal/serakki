// @vitest-environment jsdom

import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn } from "./TileActorUpdates.test/fixture";

it("keeps full-slot hit geometry and pose independent of artwork scale through resize", async () => {
	const item = createItemFn(0.625);
	const { actor, updateFn } = createHarnessFn(item);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	for (const size of [
		512,
		256,
	]) {
		updateFn(item, size);
		expect(actor.currentVisual.primary.width).toBeLessThan(size);
		expect(actor.container.hitArea?.contains(0, 0)).toBe(true);
		expect(actor.container.hitArea?.contains(size, size)).toBe(true);
		expect(actor.container.hitArea?.contains(size + 1, size)).toBe(false);
		expect(actor.container.scale.x).toBe(1);
	}
	Effect.runSync(destroyTileActorFx(actor));
});
