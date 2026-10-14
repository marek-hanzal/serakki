// @vitest-environment jsdom

import { Effect } from "effect";
import { Container, Sprite } from "pixi.js";
import { expect, it, vi } from "vitest";

import { createArtworkPreviewFx } from "~/tile-rendering/fx/createArtworkPreviewFx";

const state = vi.hoisted(
	(): {
		screen: {
			width: number;
			height: number;
		};
		stage?: Container;
		resizeFn?: () => void;
	} => ({
		screen: {
			width: 300,
			height: 200,
		},
	}),
);

vi.mock("~/tile-rendering/fx/createApplicationOwnerFx", async () => {
	const { Effect: Fx } = await import("effect");
	const { Container: PixiContainer } = await import("pixi.js");
	return {
		createApplicationOwnerFx: () => {
			const stage = new PixiContainer();
			state.stage = stage;
			return Fx.succeed({
				app: {
					screen: state.screen,
				},
				stage,
				frames: {
					invalidateFx: Fx.void,
					closeFx: Fx.void,
				},
				closeFx: Fx.sync(() =>
					stage.destroy({
						children: true,
					}),
				),
				addResizeListenerFx: (resizeFn: () => void) =>
					Fx.sync(() => {
						state.resizeFn = resizeFn;
					}),
			});
		},
	};
});

vi.mock("~/tile-rendering/fx/createTextureStoreFx", async () => {
	const { Effect: Fx } = await import("effect");
	const { Texture } = await import("pixi.js");
	return {
		createTextureStoreFx: () =>
			Fx.succeed({
				acquireFn: () => ({
					textureFx: Fx.succeed(Texture.WHITE),
					releaseFn: () => {},
				}),
				closeFx: Fx.void,
			}),
	};
});

it("keeps offset effects inside the Editor preview through parameter-only updates and resize", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const preview = yield* createArtworkPreviewFx({
					host: document.createElement("div"),
					reportFailureFn: vi.fn(),
				});
				const effect = {
					sourceUrl: "resource:light",
					color: "#FFD48A",
					scale: 2,
					offsetX: 0,
					offsetY: 0,
					intensity: 0.6,
					blend: "screen" as const,
				};
				yield* preview.updateFx({
					artworkUrls: [
						"resource:item",
					],
					scale: 0.5,
					effect,
				});
				const root = state.stage?.children[0];
				if (!(root instanceof Container)) throw new Error("Missing preview root");
				const sprite = root.children[3];
				if (!(sprite instanceof Sprite)) throw new Error("Missing preview effect");
				const tileSize = sprite.width / effect.scale;
				expect(sprite.x).toBeCloseTo(tileSize / 2);
				expect(sprite.y).toBeCloseTo(tileSize / 2);
				for (const offsets of [
					{
						offsetX: 80,
						offsetY: -60,
					},
					{
						offsetX: -80,
						offsetY: 60,
					},
				]) {
					yield* preview.updateFx({
						artworkUrls: [
							"resource:item",
						],
						scale: 0.5,
						effect: {
							...effect,
							...offsets,
						},
					});
					for (const screen of [
						{
							width: 300,
							height: 200,
						},
						{
							width: 180,
							height: 320,
						},
					]) {
						Object.assign(state.screen, screen);
						state.resizeFn?.();
						const resizedTile = sprite.width / effect.scale;
						expect(sprite.x).toBeCloseTo(resizedTile * (0.5 + offsets.offsetX / 100));
						expect(sprite.y).toBeCloseTo(resizedTile * (0.5 + offsets.offsetY / 100));
						const center = sprite.getGlobalPosition();
						expect(center.x - sprite.width / 2).toBeGreaterThanOrEqual(0);
						expect(center.y - sprite.height / 2).toBeGreaterThanOrEqual(0);
						expect(center.x + sprite.width / 2).toBeLessThanOrEqual(screen.width);
						expect(center.y + sprite.height / 2).toBeLessThanOrEqual(screen.height);
					}
				}
			}),
		),
	);
});
