// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import type { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { Group, RenderTarget, Scene, Texture } from "three/webgpu";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { boardCellSize } from "~/game-scene/constant/boardCellSize";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
import { expect, it, vi } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";
import { createArtworkPreviewFx } from "~/tile-rendering/fx/createArtworkPreviewFx";
const Uids = {
	old: 1001,
	newest: 1002,
	stale: 1003,
	current: 1004,
	itemNormal: 1005,
	itemRoughness: 1006,
	itemEmissive: 1007,
	itemGlow: 1008,
	item: 1009,
};

const MaterialUids = {
	artworkRetirementMaterial: 301,
	artworkRetirementArtwork: 302,
	artworkStaleMaterial: 303,
	artworkStaleArtwork: 304,
	artworkCurrentMaterial: 305,
	artworkCurrentArtwork: 306,
	artworkItemMaterial: 307,
	artworkItemArtwork: 308,
};

const whiteTexture = createTestTexture();

const state = vi.hoisted<{
	events: string[];
	load: Deferred.Deferred<Texture> | undefined;
	bloom: Deferred.Deferred<Texture> | undefined;
	glow: Deferred.Deferred<Texture> | undefined;
	glowBloom: Deferred.Deferred<Texture> | undefined;
	acquired: number;
	released: number;
	frame: number;
	stage: Group | undefined;
	background:
		| {
				readonly scene: Scene;
				readonly targets: Set<RenderTarget>;
				readonly paintFn: () => number;
		  }
		| undefined;
	layout: SurfaceLayout | undefined;
	store: MainActorStore | undefined;
	onReleaseFn: (() => void) | undefined;
}>(() => ({
	events: [],
	load: undefined,
	bloom: undefined,
	glow: undefined,
	glowBloom: undefined,
	acquired: 0,
	released: 0,
	frame: 0,
	stage: undefined,
	background: undefined,
	layout: undefined,
	store: undefined,
	onReleaseFn: undefined,
}));

vi.mock("~/tile-rendering/fx/createMainActorStoreFx", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~/tile-rendering/fx/createMainActorStoreFx")>();
	return {
		createMainActorStoreFx: () =>
			actual.createMainActorStoreFx().pipe(
				Effect.tap((store) =>
					Effect.sync(() => {
						state.store = store;
					}),
				),
			),
	};
});

vi.mock("~/game-scene/fx/createBoardOcclusionFx", () => ({
	createBoardOcclusionFx: () =>
		Effect.succeed({
			closeFx: Effect.void,
		}),
}));
vi.mock("~/tile-rendering/fx/createApplicationOwnerFx", async () => {
	const { Effect } = await import("effect");
	const { Group, Quaternion, Scene } = await import("three/webgpu");
	return {
		createApplicationOwnerFx: () =>
			Effect.sync(() => {
				const stage = new Group();
				state.stage = stage;
				const backgroundScene = new Scene();
				const targets = new Set<RenderTarget>();
				const beforeRender = new Set<() => void>();
				let target: RenderTarget | null = null;
				state.background = {
					scene: backgroundScene,
					targets,
					paintFn: () => {
						for (const listenerFn of beforeRender) listenerFn();
						return backgroundScene.children.filter(({ visible }) => visible).length;
					},
				};
				const canvas = document.createElement("canvas");
				canvas.width = 1200;
				canvas.height = 800;
				return {
					stage,
					backgroundScene,
					renderer: {
						autoClear: true,
						getPixelRatio: () => 1,
						getRenderTarget: () => target,
						setRenderTarget: (next: RenderTarget | null) => {
							target = next;
							if (next !== null) targets.add(next);
						},
						render: () => {},
					},
					canvas,
					screen: {
						width: 600,
						height: 400,
					},
					view: {
						x: 0,
						y: 0,
						scale: 1,
					},
					billboardQuaternion: new Quaternion(),
					updateViewFx: Effect.void,
					readProjectedBoundsFn: (bounds: SurfaceLayout) => {
						state.layout = bounds;
						return bounds;
					},
					atmosphereFog: {
						updateFx: () => Effect.void,
						closeFx: Effect.void,
					},
					atmosphereBloom: {
						updateFx: () => Effect.void,
					},
					frames: {
						reportCriticalFailureFn: () => {},
						addBeforeRenderListenerFx: (listenerFn: () => void) =>
							Effect.sync(() => {
								beforeRender.add(listenerFn);
								return () => {
									beforeRender.delete(listenerFn);
								};
							}),
						invalidateFx: Effect.sync(() => {
							state.events.push("invalidate");
						}),
						flushFx: Effect.sync(() => {
							canvas.dataset.frame = String(state.frame);
							state.events.push("flush");
						}),
						closeFx: Effect.sync(() => {
							state.events.push("frames-close");
						}),
					},
					addResizeListenerFx: () => Effect.succeed(() => {}),
					closeFx: Effect.sync(() => {
						state.events.push("app-close");
						stage.clear();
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
				acquireAdvancedMaterialFn: () => {
					const load = state.load;
					if (load === undefined) throw new Error("Missing controlled surface load.");
					return {
						normalTextureFx: Effect.succeed(whiteTexture),
						surfaceTextureFx: Deferred.await(load),
						releaseFn: () => {},
					};
				},
				acquireMaterialFn: (
					_material: unknown,
					options?: {
						readonly advancedMaterials?: boolean;
					},
				) => {
					state.acquired++;
					const load = state.load;
					const bloom = state.bloom;
					const glow = state.glow;
					const glowBloom = state.glowBloom;
					if (
						load === undefined ||
						bloom === undefined ||
						glow === undefined ||
						glowBloom === undefined
					)
						throw new Error("Missing controlled texture loads.");
					return {
						textureFx: Effect.succeed(whiteTexture),
						maskTextureFx: Effect.succeed(undefined),
						normalTextureFx:
							options?.advancedMaterials === false
								? undefined
								: Effect.succeed(whiteTexture),
						surfaceTextureFx:
							options?.advancedMaterials === false ? undefined : Deferred.await(load),
						emissiveTextureFx: Effect.succeed(whiteTexture),
						bloomTextureFx: Deferred.await(bloom),
						glowTextureFx: Deferred.await(glow),
						glowBloomTextureFx: Deferred.await(glowBloom),
						releaseFn: () => {
							state.released++;
							state.onReleaseFn?.();
						},
					};
				},
				closeFx: Effect.sync(() => {
					state.events.push("textures-close");
				}),
			}),
	};
});
vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: () =>
		Effect.succeed({
			captureFx: Effect.die("Static capture must not freeze a live shadow handoff"),
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));
vi.mock("~/tile-rendering/fx/createAtmosphereBloomFx", () => ({
	createAtmosphereBloomFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));
// Use the real clock contract and asynchronous driver; only native GPU owners are substituted.
vi.mock("~/game-scene/fx/createBoardLightingFx", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/game-scene/fx/createBoardLightingFx")>();
	const { readAtmosphereLightingFn } = await import("~/atmosphere/fn/readAtmosphereLightingFn");
	return {
		createBoardLightingFx: (props: Parameters<typeof actual.createBoardLightingFx>[0]) =>
			actual.createBoardLightingFx(props).pipe(
				Effect.map((owner) => ({
					...owner,
					setTimeFx: (time: number) =>
						owner
							.setTimeFx(time)
							.pipe(
								Effect.tap(() =>
									Effect.sync(() => state.events.push("live-tween")),
								),
							),
					setStaticTimeFx: (time: number) =>
						owner.setStaticTimeFx(time).pipe(
							Effect.tap(() =>
								Effect.sync(() => {
									expect(owner.readFn()).toEqual(
										readAtmosphereLightingFn(
											props.readEnvironmentFn().lighting,
											time,
										),
									);
									state.frame = time;
									state.events.push("lighting");
								}),
							),
						),
					closeFx: owner.closeFx.pipe(
						Effect.tap(() => Effect.sync(() => state.events.push("lighting-close"))),
					),
				})),
			),
	};
});

it("keeps the newest Space when synchronous retirement yields while an aborted publication is replaced", async () => {
	state.events = [];
	state.acquired = 0;
	state.released = 0;
	for (const channel of [
		"load",
		"bloom",
		"glow",
		"glowBloom",
	] as const) {
		const ready = Effect.runSync(Deferred.make<Texture>());
		Effect.runSync(Deferred.succeed(ready, whiteTexture));
		state[channel] = ready;
	}
	const preview = await Effect.runPromise(
		createAtmospherePreviewFx({
			host: document.createElement("div"),
			reportFailureFn: () => {},
		}),
	);
	const material = createTestArtworkMaterial({
		materialUid: MaterialUids.artworkRetirementMaterial,
		artworkUid: MaterialUids.artworkRetirementArtwork,
		albedo: "artwork:retirement",
	});
	const controller = new AbortController();
	let newest: Promise<Exit.Exit<void, unknown>> | undefined;
	let releasedAtReplacement = 0;
	try {
		await Effect.runPromise(
			preview.updateFx({
				lighting: DefaultAtmosphereLighting,
				time: 719,
				space: {
					width: 16,
					height: 16,
					mask: [],
				},
				items: Array.from(
					{
						length: 256,
					},
					(_, index) => ({
						artworkScale: 1,
						material,
						position: {
							x: index % 16,
							y: Math.floor(index / 16),
						},
					}),
				),
			}),
		);
		state.onReleaseFn = () => {
			state.onReleaseFn = undefined;
			queueMicrotask(() => {
				releasedAtReplacement = state.released;
				controller.abort();
				newest = Effect.runPromiseExit(
					preview.updateFx({
						lighting: DefaultAtmosphereLighting,
						time: 721,
						space: {
							width: 3,
							height: 2,
							mask: [],
						},
						items: [
							{
								artworkScale: 1,
								material,
								position: {
									x: 2,
									y: 0,
								},
							},
						],
					}),
				);
			});
		};
		const stale = Effect.runPromiseExit(
			preview.updateFx({
				lighting: DefaultAtmosphereLighting,
				time: 720,
				space: {
					width: 7,
					height: 5,
					mask: [],
				},
				items: [
					{
						artworkScale: 1,
						material,
						position: {
							x: 6,
							y: 4,
						},
					},
				],
			}),
			{
				signal: controller.signal,
			},
		);
		await stale;
		if (newest === undefined)
			throw new Error("The scheduler never dispatched the replacement during retirement.");
		expect(Exit.isSuccess(await newest)).toBe(true);
		expect(releasedAtReplacement).toBeGreaterThan(0);
		expect(releasedAtReplacement).toBeLessThan(256);
		expect({
			columns: state.layout?.columns,
			rows: state.layout?.rows,
			time: state.frame,
			actors: [
				...(state.store?.actors.values() ?? []),
			].map((actor) => ({
				position: actor.item.location.position,
				closed: actor.closed,
			})),
			faces: state.stage?.children[0]?.children[1]?.children.length,
		}).toEqual({
			columns: 3,
			rows: 2,
			time: 721,
			actors: [
				{
					position: {
						x: 2,
						y: 0,
					},
					closed: false,
				},
			],
			faces: 1,
		});
	} finally {
		state.onReleaseFn = undefined;
		controller.abort();
		if (newest !== undefined) await newest;
		await Effect.runPromise(preview.closeFx);
	}
	expect(state.released).toBe(state.acquired);
});

it("retains the cursor's accepted Background until the newest authored Space is ready", async () => {
	state.events = [];
	state.acquired = 0;
	state.released = 0;
	const staleLoad = Effect.runSync(Deferred.make<Texture>());
	state.load = staleLoad;
	for (const channel of [
		"bloom",
		"glow",
		"glowBloom",
	] as const) {
		const ready = Effect.runSync(Deferred.make<Texture>());
		Effect.runSync(Deferred.succeed(ready, whiteTexture));
		state[channel] = ready;
	}
	const preview = await Effect.runPromise(
		createAtmospherePreviewFx({
			host: document.createElement("div"),
			reportFailureFn: () => {},
		}),
	);
	const lightingFn = (midnight: string, noon: string): AtmosphereLightingSchema.Type => ({
		shadowCapacity: 1,
		phases: DefaultAtmosphereLighting.phases
			.filter(({ uid }) => uid === 1 || uid === 5)
			.map((phase) => ({
				...phase,
				blend: {
					duration: 0,
				},
				frame: {
					...phase.frame,
					background: {
						visible: true,
						mode: "repeat",
						color: phase.uid === 1 ? midnight : noon,
						scale: 2,
						bloom: 0,
						illumination: phase.frame.board,
						maxBrightness: 1,
						saturation: 1,
					},
				},
			})),
	});
	const background = state.background;
	if (background === undefined) throw new Error("Missing Background render fixture.");
	await Effect.runPromise(
		preview.updateFx({
			lighting: lightingFn("#FF0000", "#00FF00"),
			time: "cursor",
			items: [],
		}),
	);
	const sampleLayout = state.layout;
	const acceptedNoon = [
		...background.targets,
	].at(1);
	if (acceptedNoon === undefined) throw new Error("Missing accepted Noon target.");
	const disposeAcceptedNoon = vi.fn();
	acceptedNoon.addEventListener("dispose", disposeAcceptedNoon);
	const stale = Effect.runFork(
		preview.updateFx({
			lighting: lightingFn("#660000", "#006600"),
			time: 720,
			space: {
				width: 11,
				height: 7,
				mask: [],
			},
			items: [
				{
					artworkScale: 1,
					material: createTestArtworkMaterial({
						materialUid: MaterialUids.artworkStaleMaterial,
						artworkUid: MaterialUids.artworkStaleArtwork,
						albedo: "artwork:stale",
					}),
					position: {
						x: 10,
						y: 6,
					},
				},
			],
		}),
	);
	try {
		await vi.waitFor(() => expect(state.acquired).toBe(1));
		const staleNoon = [
			...background.targets,
		].at(3);
		if (staleNoon === undefined) throw new Error("Missing staged Noon target.");
		const disposeStaleNoon = vi.fn();
		staleNoon.addEventListener("dispose", disposeStaleNoon);
		expect(background.paintFn()).toBe(1);
		await Effect.runPromise(preview.setCursorTimeFx(720));
		expect(background.paintFn()).toBe(1);
		expect(disposeAcceptedNoon).toHaveBeenCalledTimes(0);
		expect(state.layout).toEqual(sampleLayout);
		const ready = Effect.runSync(Deferred.make<Texture>());
		state.load = ready;
		const current = Effect.runFork(
			preview.updateFx({
				lighting: lightingFn("#000066", "#0000FF"),
				time: "cursor",
				space: {
					width: 3,
					height: 2,
					mask: [
						{
							x: 1,
							y: 1,
						},
					],
				},
				items: [
					{
						artworkScale: 1,
						material: createTestArtworkMaterial({
							materialUid: MaterialUids.artworkCurrentMaterial,
							artworkUid: MaterialUids.artworkCurrentArtwork,
							albedo: "artwork:current",
						}),
						position: {
							x: 2,
							y: 0,
						},
					},
				],
			}),
		);
		await vi.waitFor(() => expect(state.acquired).toBe(2));
		await Effect.runPromise(preview.setCursorTimeFx(705));
		await Effect.runPromise(Deferred.succeed(ready, whiteTexture));
		await Effect.runPromise(Fiber.join(current));
		expect(state.frame).toBe(705);
		const artwork = state.stage?.children[0]?.children[1];
		expect(state.layout).toMatchObject({
			columns: 3,
			rows: 2,
		});
		expect(artwork?.children).toHaveLength(1);
		expect(artwork?.children[0]?.position.toArray()).toEqual([
			2 * boardCellSize,
			0,
			0,
		]);
		const face = artwork?.children[0];
		await Effect.runPromise(preview.setCursorTimeFx(720));
		expect(state.frame).toBe(720);
		expect(background.paintFn()).toBe(1);
		expect(background.scene.children).toHaveLength(4);
		expect(disposeAcceptedNoon).toHaveBeenCalledTimes(1);
		expect(state.acquired).toBe(2);
		expect(artwork?.children[0]).toBe(face);
		expect(state.events).not.toContain("live-tween");
		await Effect.runPromise(Deferred.succeed(staleLoad, whiteTexture));
		await Effect.runPromise(Fiber.join(stale));
		expect(background.paintFn()).toBe(1);
		expect(disposeStaleNoon).toHaveBeenCalledTimes(1);
		expect(state.layout).toMatchObject({
			columns: 3,
			rows: 2,
		});
		expect(artwork?.children).toHaveLength(1);
		expect(state.released).toBe(1);
		await Effect.runPromise(
			preview.updateFx({
				lighting: DefaultAtmosphereLighting,
				time: 720,
				items: [],
			}),
		);
		expect(state.layout).toEqual(sampleLayout);
		expect(artwork?.children).toHaveLength(0);
	} finally {
		await Effect.runPromise(Fiber.interrupt(stale));
		await Effect.runPromise(preview.closeFx);
	}
	expect(state.released).toBe(2);
});

it("retires Board, Item and queued thumbnail previews before pending material maps can publish", async () => {
	for (const composition of [
		"board",
		"item",
		"thumbnail",
	] as const) {
		state.events = [];
		state.acquired = 0;
		state.released = 0;
		const surface = Effect.runSync(Deferred.make<Texture>());
		state.load = surface;
		const bloom = Effect.runSync(Deferred.make<Texture>());
		state.bloom = bloom;
		const glow = Effect.runSync(Deferred.make<Texture>());
		state.glow = glow;
		const glowBloom = Effect.runSync(Deferred.make<Texture>());
		state.glowBloom = glowBloom;
		const base = createTestArtworkMaterial({
			materialUid: MaterialUids.artworkItemMaterial,
			artworkUid: MaterialUids.artworkItemArtwork,
			albedo: "artwork:item",
		});
		const material = {
			...base,
			definition: {
				...base.definition,
				normal: {
					artworkUid: Uids.itemNormal,
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: Uids.itemRoughness,
					factor: 1,
				},
				emissive: {
					artworkUid: Uids.itemEmissive,
					color: "#FFFFFF",
					intensity: 1,
					bloom: {
						intensity: 1,
						radius: 0.25,
					},
				},
				glow: {
					scale: 1,
					artworkUid: Uids.itemGlow,
					color: "#FFFFFF",
					intensity: 1,
					offset: {
						x: 100,
						y: 0,
					},
					bloom: {
						intensity: 1,
						radius: 0.25,
					},
				},
			},
			normal: "artwork:item-normal",
			roughness: "artwork:item-roughness",
			emissive: "artwork:item-emissive",
			glow: "artwork:item-glow",
		};
		const props = {
			host: document.createElement("div"),
			reportFailureFn: () => {},
		};
		const scope = Effect.runSync(Scope.make());
		let updateFx: Effect.Effect<void, unknown>;
		let closeFx: Effect.Effect<void>;
		if (composition !== "item") {
			const runtime = await Effect.runPromise(createAtmospherePreviewFx(props));
			const frame = {
				lighting: DefaultAtmosphereLighting,
				time: 720,
				items: [
					{
						artworkScale: 1,
						material,
					},
				],
			};
			updateFx =
				composition === "thumbnail"
					? Effect.all(
							[
								0,
								1,
							].map(() =>
								runtime.renderToCanvasFx(frame, document.createElement("canvas")),
							),
							{
								concurrency: "unbounded",
								discard: true,
							},
						)
					: runtime.updateFx(frame);
			closeFx = runtime.closeFx;
		} else {
			const runtime = await Effect.runPromise(
				createArtworkPreviewFx(props).pipe(Scope.provide(scope)),
			);
			updateFx = runtime.updateFx({
				material,
				scale: 1,
			});
			closeFx = Scope.close(scope, Exit.void);
		}
		const pending = Effect.runFork(updateFx);
		await vi.waitFor(() => expect(state.acquired).toBe(1));
		await Effect.runPromise(Deferred.succeed(surface, whiteTexture));
		await Effect.runPromise(Deferred.succeed(bloom, whiteTexture));
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(state.events).not.toContain("lighting");
		expect(state.events).not.toContain("flush");
		await Effect.runPromise(closeFx);
		const exit = await Effect.runPromise(Fiber.await(pending));
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(state.released).toBe(1);
		expect(state.events).toEqual([
			"invalidate",
			"invalidate",
			"frames-close",
			"lighting-close",
			"textures-close",
			"app-close",
		]);
		await Effect.runPromise(Deferred.succeed(glow, whiteTexture));
		await Effect.runPromise(Deferred.succeed(glowBloom, whiteTexture));
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(state.events).not.toContain("lighting");
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("copies settled thumbnails after fresh frames and retires paused frame waits with their caller or preview", async () => {
	state.events = [];
	state.acquired = 0;
	state.released = 0;
	const frames = new Map<number, FrameRequestCallback>();
	let nextFrameId = 0;
	const requestFrame = vi
		.spyOn(window, "requestAnimationFrame")
		.mockImplementation((callback) => {
			const id = ++nextFrameId;
			frames.set(id, callback);
			return id;
		});
	const cancelFrame = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
		frames.delete(id);
	});
	const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	const advanceFrameFn = () => {
		const callbacks = Array.from(frames.values());
		frames.clear();
		for (const callback of callbacks) callback(nextFrameId * 16);
	};
	const firstLoad = Effect.runSync(Deferred.make<Texture>());
	const secondLoad = Effect.runSync(Deferred.make<Texture>());
	state.load = firstLoad;
	for (const channel of [
		"bloom",
		"glow",
		"glowBloom",
	] as const) {
		const ready = Effect.runSync(Deferred.make<Texture>());
		Effect.runSync(Deferred.succeed(ready, whiteTexture));
		state[channel] = ready;
	}
	const preview = await Effect.runPromise(
		createAtmospherePreviewFx({
			host: document.createElement("div"),
			layout: "item",
			reportFailureFn: () => {},
		}),
	);
	const copied: string[] = [];
	const targets = [
		document.createElement("canvas"),
		document.createElement("canvas"),
		document.createElement("canvas"),
		document.createElement("canvas"),
	];
	const appearances = [
		{
			materialUid: 401,
			artworkUid: 402,
			albedo: "artwork:0",
		},
		{
			materialUid: 403,
			artworkUid: 404,
			albedo: "artwork:1",
		},
		{
			materialUid: 405,
			artworkUid: 406,
			albedo: "artwork:2",
		},
		{
			materialUid: 407,
			artworkUid: 408,
			albedo: "artwork:3",
		},
	];
	const requestFx = (index: number) => {
		const appearance = appearances[index];
		if (appearance === undefined) throw new Error("Missing thumbnail appearance");
		const target = targets[index];
		if (target === undefined) throw new Error("Missing thumbnail target.");
		Object.defineProperty(target, "getContext", {
			value: () => ({
				drawImage: (source: HTMLCanvasElement) => {
					copied.push(`${index}:${source.dataset.frame}`);
				},
			}),
		});
		return preview.renderToCanvasFx(
			{
				lighting: DefaultAtmosphereLighting,
				time: 720 + index,
				items: [
					{
						artworkScale: 1,
						material: createTestArtworkMaterial(appearance),
					},
				],
			},
			target,
		);
	};
	const pending = Effect.runFork(
		Effect.all(
			[
				requestFx(0),
				requestFx(1),
			],
			{
				concurrency: "unbounded",
			},
		),
	);
	try {
		await vi.waitFor(() => expect(state.acquired).toBe(1));
		expect(copied).toEqual([]);
		state.load = secondLoad;
		await Effect.runPromise(Deferred.succeed(firstLoad, whiteTexture));
		await vi.waitFor(() => expect(frames.size).toBe(1));
		expect(state.acquired).toBe(1);
		expect(copied).toEqual([]);
		advanceFrameFn();
		await vi.waitFor(() => expect(state.acquired).toBe(2));
		expect(copied).toEqual([
			"0:720",
		]);
		await Effect.runPromise(Deferred.succeed(secondLoad, whiteTexture));
		await vi.waitFor(() => expect(frames.size).toBe(1));
		expect(copied).toEqual([
			"0:720",
		]);
		advanceFrameFn();
		await Effect.runPromise(Fiber.join(pending));
		expect(copied).toEqual([
			"0:720",
			"1:721",
		]);
		expect(state.events).not.toContain("live-tween");
		for (const target of targets.slice(0, 2)) {
			expect(target.width).toBe(1200);
			expect(target.height).toBe(800);
		}
		// A hidden browser can stop delivering frames without owning capture retirement.
		hidden.mockReturnValue(true);
		const controller = new AbortController();
		const cancelled = Effect.runPromiseExit(requestFx(2), {
			signal: controller.signal,
		});
		await vi.waitFor(() => expect(frames.size).toBe(1));
		const cancelledFrame = Array.from(frames.keys())[0];
		const queued = Effect.runPromiseExit(requestFx(3));
		controller.abort();
		const cancelledExit = await cancelled;
		expect(Exit.isFailure(cancelledExit) && Cause.hasInterruptsOnly(cancelledExit.cause)).toBe(
			true,
		);
		expect(cancelFrame).toHaveBeenCalledWith(cancelledFrame);
		await vi.waitFor(() => {
			expect(state.acquired).toBe(4);
			expect(frames.size).toBe(1);
		});
		const lateFrame = Array.from(frames.values())[0];
		await Effect.runPromise(preview.closeFx);
		const queuedExit = await queued;
		expect(Exit.isFailure(queuedExit) && Cause.hasInterruptsOnly(queuedExit.cause)).toBe(true);
		expect(frames.size).toBe(0);
		lateFrame?.(64);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(copied).toEqual([
			"0:720",
			"1:721",
		]);
	} finally {
		await Effect.runPromise(preview.closeFx);
		requestFrame.mockRestore();
		cancelFrame.mockRestore();
		hidden.mockRestore();
	}
	expect(state.released).toBe(4);
});
