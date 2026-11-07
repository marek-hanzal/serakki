// @vitest-environment jsdom

import { Effect } from "effect";
import type { Texture } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { createHarnessFn, createItemFn, palette } from "./TileActorUpdates.test/fixture";

it("retains progress canvas and GPU storage until dimensions change, then retires each texture once", async () => {
	const context = {
		fillStyle: "",
		globalAlpha: 1,
		clearRect: () => {},
		beginPath: () => {},
		roundRect: () => {},
		fill: () => {},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: jsdom has no Canvas2D; only paint calls are replaced, while the actor, materials, textures and retirement are real.
	} as unknown as CanvasRenderingContext2D;
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
	const created = vi.spyOn(document, "createElement");
	const item = {
		...createItemFn(0.8),
		progressRatio: 0,
	};
	const { actor, updateFn } = createHarnessFn(item);
	try {
		await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
		updateFn(item, 100);
		const first = actor.progressBar.material.map;
		if (first === null) throw new Error("Missing progress texture.");
		const canvas: unknown = first.image;
		if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Missing progress canvas.");
		const disposeFirst = vi.spyOn(first, "dispose");
		const initialVersion = first.version;
		const materialVersion = actor.progressBar.material.version;
		const textures = new Set<Texture>([
			first,
		]);
		for (let index = 1; index < 100; index++) {
			updateFn(
				{
					...item,
					progressRatio: index / 99,
				},
				100,
			);
			const texture = actor.progressBar.material.map;
			if (texture === null) throw new Error("Progress lost its texture.");
			textures.add(texture);
		}
		expect(created.mock.calls.filter(([tag]) => tag === "canvas")).toHaveLength(1);
		expect(textures.size).toBe(1);
		expect(first.version).toBeGreaterThan(initialVersion);
		expect(actor.progressBar.material.version).toBe(materialVersion);
		expect(disposeFirst).not.toHaveBeenCalled();
		const colors = {
			...palette,
			accent: 0x00ff00,
			overlay: 0x440011,
		};
		updateFn(
			{
				...item,
				progressRatio: 0.25,
			},
			100.01,
			colors,
		);
		expect(actor.progressBar.material.map).toBe(first);
		const unchangedVersion = first.version;
		updateFn(
			{
				...item,
				progressRatio: 0.25,
			},
			100.01,
			colors,
		);
		expect(first.version).toBe(unchangedVersion);
		updateFn(
			{
				...item,
				progressRatio: undefined,
			},
			100.01,
			colors,
		);
		expect(actor.progressBar.visible).toBe(false);
		updateFn(
			{
				...item,
				progressRatio: 0.75,
			},
			100.01,
			colors,
		);
		expect(actor.progressBar.visible).toBe(true);
		expect(actor.progressBar.material.map).toBe(first);
		expect(disposeFirst).not.toHaveBeenCalled();
		updateFn(
			{
				...item,
				progressRatio: 0.5,
			},
			200,
			colors,
		);
		const resized = actor.progressBar.material.map;
		if (resized === null) throw new Error("Resize lost its progress texture.");
		expect(resized).not.toBe(first);
		expect(resized.image).toBe(canvas);
		expect(disposeFirst).toHaveBeenCalledOnce();
		expect(created.mock.calls.filter(([tag]) => tag === "canvas")).toHaveLength(1);
		const disposeResized = vi.spyOn(resized, "dispose");
		updateFn(
			{
				...item,
				progressRatio: 0,
			},
			200,
			colors,
		);
		expect(actor.progressBar.material.map).toBe(resized);
		Effect.runSync(destroyTileActorFx(actor));
		Effect.runSync(destroyTileActorFx(actor));
		expect(disposeFirst).toHaveBeenCalledOnce();
		expect(disposeResized).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(destroyTileActorFx(actor));
	}
});
