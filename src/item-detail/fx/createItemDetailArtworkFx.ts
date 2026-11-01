import { Effect, Exit, Fiber, Scope } from "effect";
import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readTileActorVisualFx } from "~/tile-presentation/fx/readTileActorVisualFx";

export namespace createItemDetailArtworkFx {
	export interface Owner {
		readonly readFx: (itemUid: string) => Effect.Effect<MediaUrl, unknown>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const thumbnailLighting = {
	lighting: {
		type: "fixed",
		shadowCapacity: 1,
		frame: {
			maxBrightness: 1,
			bloom: 0,
			saturation: 1,
			board: {
				color: "#FFFFFF",
				intensity: 0.12,
			},
			items: {
				color: "#FFFFFF",
				intensity: 0.12,
			},
		},
	},
	time: 720,
	lights: [
		{
			id: "detail-thumbnail-light",
			ownerId: "detail-thumbnail-light",
			x: 1.5 - Math.SQRT1_2 * 0.75,
			y: 1.5 - Math.SQRT1_2 * 0.75,
			color: 0xffffff,
			intensity: 3,
			radius: 5,
			saturation: 1,
			itemTint: {
				color: 0xffffff,
				intensity: 1,
			},
		},
	],
} as const satisfies Omit<createAtmospherePreviewFx.Frame, "items">;

const readMaterialKeyFn = (material: ArtworkMaterial): string =>
	JSON.stringify([
		material.definition,
		...[
			material.albedo,
			material.normal,
			material.roughness,
			material.metallic,
			material.specular,
			material.emissive,
			material.glow,
		].map((source) => (source === undefined ? null : readMediaUrlKeyFn(source))),
	]);

/** One open Detail owns native acquisition and static pixels; individual readers only join them. */
export const createItemDetailArtworkFx = Effect.fn("createItemDetailArtworkFx")(function* ({
	game,
	host,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly host: HTMLElement;
}) {
	const scope = yield* Scope.make();
	const captures = yield* Scope.make();
	const pixels = new Map<string, Fiber.Fiber<MediaUrl, unknown>>();
	let closed = false;
	let failure: unknown = null;
	const previewFx = yield* Effect.cached(
		Effect.acquireRelease(
			createAtmospherePreviewFx({
				host,
				layout: "item",
				transparent: true,
				reportFailureFn: (cause) => {
					failure = cause;
				},
			}),
			(preview) => preview.closeFx,
			{
				interruptible: true,
			},
		).pipe(Scope.provide(scope)),
	);
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			pixels.clear();
		}).pipe(
			// Readers join native completion before its borrowed renderer is released.
			Effect.andThen(Scope.close(captures, Exit.void)),
			Effect.ensuring(Scope.close(scope, Exit.void)),
			Effect.exit,
		),
	);
	return {
		readFx: Effect.fn("ItemDetailArtwork.readFx")(function* (itemUid: string) {
			if (closed) return yield* Effect.interrupt;
			const item = game.config.itemById.get(itemUid);
			if (item === undefined)
				return yield* Effect.fail(
					new ItemNotFoundError({
						itemUid,
					}),
				);
			const visual = yield* readTileActorVisualFx({
				game,
				item,
			});
			const material = visual.material;
			const definition = material.definition;
			if (
				[
					definition.normal,
					definition.roughness,
					definition.metallic,
					definition.specular,
					definition.emissive,
					definition.glow,
				].every((channel) => channel === undefined)
			)
				return material.albedo;
			const key = readMaterialKeyFn(material);
			let pending = pixels.get(key);
			if (pending === undefined) {
				pending = yield* Effect.forkIn(
					Effect.gen(function* () {
						const preview = yield* previewFx;
						if (closed) return yield* Effect.interrupt;
						if (failure !== null) return yield* Effect.fail(failure);
						const target = document.createElement("canvas");
						yield* preview.renderToCanvasFx(
							{
								...thumbnailLighting,
								items: [
									{
										itemUid,
										artworkScale: 1,
										material,
										lighting: {
											shadow: false,
											shadowOffset: {
												x: 0,
												y: 0,
											},
											occlusionColor: "#FFFFFF",
										},
									},
								],
							},
							target,
						);
						if (closed) return yield* Effect.interrupt;
						if (failure !== null) return yield* Effect.fail(failure);
						return yield* Effect.try(() => target.toDataURL("image/png"));
					}),
					captures,
				);
				pixels.set(key, pending);
			}
			// A retired sticky/header reader must not cancel another icon's shared capture.
			return yield* Fiber.join(pending);
		}),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies createItemDetailArtworkFx.Owner;
});
