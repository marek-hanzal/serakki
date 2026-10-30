// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { Texture } from "pixi.js";
import { expect, it, vi } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

const state = vi.hoisted<{
	events: string[];
	load: Deferred.Deferred<Texture> | undefined;
	bloom: Deferred.Deferred<Texture> | undefined;
	acquired: number;
	released: number;
}>(() => ({
	events: [],
	load: undefined,
	bloom: undefined,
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
						reportCriticalFailureFn: () => {},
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
				acquireMaterialFn: () => {
					state.acquired++;
					const load = state.load;
					const bloom = state.bloom;
					if (load === undefined || bloom === undefined)
						throw new Error("Missing controlled texture loads.");
					return {
						textureFx: Effect.succeed(Texture.EMPTY),
						shadowTextureFx: Effect.succeed(Texture.EMPTY),
						occlusionTextureFx: Effect.succeed(Texture.EMPTY),
						normalTextureFx: Effect.succeed(Texture.EMPTY),
						surfaceTextureFx: Deferred.await(load),
						emissiveTextureFx: Effect.succeed(Texture.EMPTY),
						bloomTextureFx: Deferred.await(bloom),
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
vi.mock("~/game-scene/fx/createBoardLightingFx", async () => {
	const { Effect } = await import("effect");
	return {
		createBoardLightingFx: () =>
			Effect.succeed({
				setTimeFx: () =>
					Effect.sync(() => {
						state.events.push("lighting");
					}),
				closeFx: Effect.sync(() => {
					state.events.push("lighting-close");
				}),
			}),
	};
});

import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";

import { createArtworkPreviewFx } from "~/tile-rendering/fx/createArtworkPreviewFx";

it("retires direct Board and Item facade previews before pending material maps can publish", async () => {
	for (const composition of [
		"board",
		"item",
	] as const) {
		state.events = [];
		state.acquired = 0;
		state.released = 0;
		const surface = Effect.runSync(Deferred.make<Texture>());
		state.load = surface;
		const bloom = Effect.runSync(Deferred.make<Texture>());
		state.bloom = bloom;
		const base = createTestArtworkMaterial("artwork:item");
		const material = {
			...base,
			definition: {
				...base.definition,
				normal: {
					artworkUid: "item-normal",
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: "item-roughness",
					factor: 1,
				},
				emissive: {
					artworkUid: "item-emissive",
					color: "#FFFFFF",
					intensity: 1,
					bloom: {
						intensity: 1,
						radius: 0.25,
					},
				},
			},
			normal: "artwork:item-normal",
			roughness: "artwork:item-roughness",
			emissive: "artwork:item-emissive",
		};
		const props = {
			host: document.createElement("div"),
			reportFailureFn: () => {},
		};
		const scope = Effect.runSync(Scope.make());
		let updateFx: Effect.Effect<void, unknown>;
		let closeFx: Effect.Effect<void>;
		if (composition === "board") {
			const runtime = await Effect.runPromise(createAtmospherePreviewFx(props));
			updateFx = runtime.updateFx({
				lighting: DefaultAtmosphereLighting,
				time: 720,
				items: [
					{
						itemUid: "item",
						artworkScale: 1,
						material,
					},
				],
			});
			closeFx = runtime.closeFx;
		} else {
			const runtime = await Effect.runPromise(
				createArtworkPreviewFx(props).pipe(Scope.provide(scope)),
			);
			updateFx = runtime.updateFx({
				materials: [
					material,
				],
				scale: 1,
			});
			closeFx = Scope.close(scope, Exit.void);
		}
		const pending = Effect.runFork(updateFx);
		await vi.waitFor(() => expect(state.acquired).toBe(1));
		await Effect.runPromise(closeFx);
		const exit = await Effect.runPromise(Fiber.await(pending));
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(state.released).toBe(1);
		expect(state.events).toEqual([
			"invalidate",
			"frames-close",
			"lighting-close",
			"textures-close",
			"app-close",
		]);
		await Effect.runPromise(Deferred.succeed(surface, Texture.EMPTY));
		await Effect.runPromise(Deferred.succeed(bloom, Texture.EMPTY));
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(state.events).not.toContain("lighting");
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
