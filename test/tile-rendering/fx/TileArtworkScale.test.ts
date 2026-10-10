// @vitest-environment jsdom

import { Effect } from "effect";
import { Container } from "pixi.js";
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
	updateFn(
		{
			...item,
			artworkScale: 1,
		},
		256,
	);
	expect(actor.currentVisual.primary.width).toBe(256);
	expect(actor.container.scale.x).toBe(1);
	Effect.runSync(destroyTileActorFx(actor));
});

it("keeps overflowing effects bound to visual pose and alpha while drawing above sibling actors", async () => {
	const item = {
		...createItemFn(0.5),
		effect: {
			sourceUrl: "resource:light",
			color: "#FFD48A",
			scale: 2,
			intensity: 0.6,
			blend: "screen" as const,
		},
	};
	const { actor, effectLayers, updateFn } = createHarnessFn(item);
	const stage = new Container();
	stage.addChild(actor.container, new Container(), effectLayers.multiply, effectLayers.screen);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	updateFn(item, 100);
	const sprite = actor.currentVisual.effectSprite;
	expect(sprite).toBeDefined();
	if (sprite === undefined) return;
	expect(sprite.parent).toBe(actor.currentVisual.container);
	expect(sprite.parentRenderLayer).toBe(effectLayers.screen);
	expect(sprite.width).toBe(200);
	expect(actor.container.hitArea?.contains(101, 50)).toBe(false);
	actor.container.position.set(40, 20);
	actor.lifecycleLayer.scale.set(0.5);
	actor.container.alpha = 0.5;
	actor.currentVisual.container.alpha = 0.5;
	expect(sprite.getGlobalPosition()).toMatchObject({
		x: 90,
		y: 70,
	});
	expect(sprite.getGlobalAlpha()).toBeCloseTo(0.15);
	Effect.runSync(destroyTileActorFx(actor));
	expect(effectLayers.screen.renderLayerChildren).toHaveLength(0);
	stage.destroy({
		children: true,
	});
});

it("retires an effect through artwork crossfade even when the base texture stays unchanged", async () => {
	const item = {
		...createItemFn(1),
		effect: {
			sourceUrl: "resource:light",
			color: "#FFD48A",
			scale: 1.5,
			intensity: 0.6,
			blend: "screen" as const,
		},
	};
	const completions: Array<() => void> = [];
	const { actor, effectLayers, updateFn } = createHarnessFn(item, (completeFn) =>
		completions.push(completeFn),
	);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	const oldVisual = actor.currentVisual;
	updateFn(
		{
			...item,
			effect: undefined,
		},
		100,
	);
	await vi.waitFor(() => expect(completions).toHaveLength(1));
	expect(actor.currentVisual).not.toBe(oldVisual);
	expect(actor.currentVisual.effectSprite).toBeUndefined();
	expect(oldVisual.container.destroyed).toBe(false);
	expect(effectLayers.screen.renderLayerChildren).toContain(oldVisual.effectSprite);
	completions[0]?.();
	expect(oldVisual.container.destroyed).toBe(true);
	expect(effectLayers.screen.renderLayerChildren).toHaveLength(0);
	Effect.runSync(destroyTileActorFx(actor));
});

it("animates unit depletion on the retained artwork without touching its badge", async () => {
	const item = createItemFn(0.8);
	const { actor, animateFx, updateFn } = createHarnessFn(item);
	await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
	updateFn(item, 256);
	const visual = actor.currentVisual;
	updateFn(
		{
			...item,
			colorFraction: 0.4,
		},
		256,
	);
	expect(actor.currentVisual).toBe(visual);
	expect(animateFx).toHaveBeenCalledWith({
		actor,
		channel: "artwork-color",
		durationMs: 300,
		toFraction: 0.4,
	});
	expect(visual.unitsFadeUniforms.uniforms.uColorFraction).toBe(1);
	expect(visual.badge.visible).toBe(false);
	visual.unitsFadeUniforms.uniforms.uColorFraction = 0.7;
	for (let index = 0; index < 10; index += 1) {
		updateFn(
			{
				...item,
				colorFraction: 0.4,
			},
			256,
		);
	}
	expect(animateFx).toHaveBeenCalledTimes(1);
	expect(visual.unitsFadeUniforms.uniforms.uColorFraction).toBe(0.7);
	updateFn(item, 256);
	expect(animateFx).toHaveBeenLastCalledWith({
		actor,
		channel: "artwork-color",
		durationMs: 300,
		toFraction: 1,
	});
	Effect.runSync(destroyTileActorFx(actor));
});
