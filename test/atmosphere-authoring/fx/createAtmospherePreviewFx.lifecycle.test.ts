// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { Texture } from "pixi.js";
import { expect, it, vi } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";

const state = vi.hoisted<{
	events: string[];
	load: Deferred.Deferred<Texture> | undefined;
	acquired: number;
	released: number;
}>(() => ({
	events: [],
	load: undefined,
	acquired: 0,
	released: 0,
}));

vi.mock("~/tile-rendering/fx/createApplicationOwnerFx", async () => {
	const { Effect } = await import("effect");
	const { Container } = await import("pixi.js");
	return {
		createApplicationOwnerFx: () =>
			Effect.sync(() => {
				const stage = new Container();
				return {
					stage,
					app: {
						screen: {
							width: 600,
							height: 400,
						},
					},
					frames: {
						invalidateFx: Effect.sync(() => {
							state.events.push("invalidate");
						}),
						closeFx: Effect.sync(() => {
							state.events.push("frames-close");
						}),
					},
					addResizeListenerFx: () => Effect.succeed(() => {}),
					closeFx: Effect.sync(() => {
						state.events.push("app-close");
						stage.destroy({
							children: true,
						});
					}),
				};
			}),
	};
});
vi.mock("~/tile-rendering/fx/createTextureStoreFx", async () => {
	const { Deferred, Effect } = await import("effect");
	return {
		createTextureStoreFx: () =>
			Effect.succeed({
				acquireFn: () => {
					state.acquired++;
					const load = state.load;
					if (load === undefined) throw new Error("Missing controlled texture load.");
					return {
						textureFx: Deferred.await(load),
						shadowTextureFx: Deferred.await(load),
						releaseFn: () => {
							state.released++;
						},
					};
				},
				closeFx: Effect.sync(() => {
					state.events.push("textures-close");
				}),
			}),
	};
});
vi.mock("~/tile-rendering/fx/readScenePaletteFx", async () => {
	const { Effect } = await import("effect");
	return {
		readScenePaletteFx: () =>
			Effect.succeed({
				gridA: 0x111111,
				gridB: 0x222222,
				line: 0,
				surface: 0,
			}),
	};
});
vi.mock("~/game-scene/fx/createBoardAtmosphereOverlayFx", async () => {
	const { Effect } = await import("effect");
	return {
		createBoardAtmosphereOverlayFx: () =>
			Effect.succeed({
				setLightingFx: () =>
					Effect.sync(() => {
						state.events.push("lighting");
					}),
				closeFx: Effect.sync(() => {
					state.events.push("overlay-close");
				}),
			}),
	};
});

import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";

it("joins a pending face load before retiring the preview and never publishes its late result", async () => {
	state.load = Effect.runSync(Deferred.make<Texture>());
	const runtime = await Effect.runPromise(
		createAtmospherePreviewFx({
			host: document.createElement("div"),
			reportFailureFn: () => {},
		}),
	);
	const pending = Effect.runFork(
		runtime.updateFx({
			lighting: DefaultAtmosphereLighting,
			time: 720,
			items: [
				{
					itemUid: "item",
					artworkScale: 1,
					sourceUrl: "artwork:item",
				},
			],
		}),
	);
	await vi.waitFor(() => expect(state.acquired).toBe(1));
	await Effect.runPromise(runtime.closeFx);
	const exit = await Effect.runPromise(Fiber.await(pending));
	expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
	expect(state.released).toBe(1);
	expect(state.events).toEqual([
		"invalidate",
		"frames-close",
		"overlay-close",
		"textures-close",
		"app-close",
	]);
	await Effect.runPromise(Deferred.succeed(state.load, Texture.EMPTY));
	expect(state.events).not.toContain("lighting");
});
