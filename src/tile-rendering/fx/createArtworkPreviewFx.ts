import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect } from "effect";
import { Container, Graphics, Sprite, Texture } from "pixi.js";

import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { updateArtworkEffectFx } from "~/tile-rendering/fx/updateArtworkEffectFx";
import { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";

export namespace createArtworkPreviewFx {
	export interface Artwork {
		readonly artworkUrls: readonly MediaUrl[];
		readonly scale: number;
		readonly effect?: TileActorVisual["effect"];
	}
	export interface Runtime {
		readonly updateFx: (artwork: Artwork) => Effect.Effect<void, unknown>;
	}
}

/** Retains a demand-rendered Studio preview; each source replacement publishes all textures together. */
export const createArtworkPreviewFx = Effect.fn("createArtworkPreviewFx")(function* ({
	host,
	reportFailureFn,
}: {
	readonly host: HTMLElement;
	readonly reportFailureFn: (cause: unknown) => void;
}) {
	const application = yield* Effect.acquireRelease(
		createApplicationOwnerFx({
			host,
			reportCriticalFailureFn: reportFailureFn,
		}),
		(owner) => owner.closeFx,
		{
			interruptible: true,
		},
	);
	const textures = yield* Effect.acquireRelease(createTextureStoreFx(), (store) =>
		store.closeFx.pipe(Effect.orDie),
	);
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const root = new Container({
		eventMode: "none",
	});
	const background = new Graphics();
	const primary = new Sprite(Texture.EMPTY);
	const composite = new Sprite(Texture.EMPTY);
	const effectSprite = new Sprite(Texture.EMPTY);
	root.addChild(background, primary, composite, effectSprite);
	application.stage.addChild(root);
	let artwork: createArtworkPreviewFx.Artwork = {
		artworkUrls: [],
		scale: 1,
	};
	let loadedKey: string | undefined;
	let leases: readonly TextureStore.Lease[] = [];
	let generation = 0;
	let closed = false;
	const layoutFx = Effect.gen(function* () {
		const { width, height } = application.app.screen;
		const effect = artwork.effect;
		const offsetSpan =
			effect === undefined
				? 0
				: (2 * Math.max(Math.abs(effect.offsetX), Math.abs(effect.offsetY))) / 100;
		const span = Math.max(1.35, (effect?.scale ?? 1) + offsetSpan + 0.25);
		const tileSize = Math.min(width, height) / span;
		root.position.set((width - tileSize) / 2, (height - tileSize) / 2);
		background.clear();
		for (let y = -1; y <= 1; y += 1) {
			for (let x = -1; x <= 1; x += 1) {
				background.rect(x * tileSize, y * tileSize, tileSize, tileSize).fill({
					color: (x + y) % 2 === 0 ? 0x292d36 : 0x242830,
				});
			}
		}
		background.rect(0, 0, tileSize, tileSize).stroke({
			color: 0x647080,
			width: 1,
		});
		const faceSize = tileSize * artwork.scale;
		const inset = (tileSize - faceSize) / 2;
		const layered = artwork.artworkUrls.length > 1;
		const artSize = faceSize * (layered ? 0.75 : 1);
		primary.position.set(inset, inset);
		primary.width = artSize;
		primary.height = artSize;
		composite.position.set(inset + faceSize - artSize, inset + faceSize - artSize);
		composite.width = artSize;
		composite.height = artSize;
		effectSprite.visible = artwork.effect !== undefined;
		if (artwork.effect !== undefined) {
			yield* updateArtworkEffectFx({
				effect: artwork.effect,
				size: tileSize,
				sprite: effectSprite,
			});
		}
		yield* application.frames.invalidateFx;
	});
	yield* application.addResizeListenerFx(() => runSyncFn(layoutFx));
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			closed = true;
			generation += 1;
			for (const lease of leases) lease.releaseFn();
			leases = [];
		}),
	);
	// Stop demand frames before texture finalizers can unload their GPU sources.
	yield* Effect.addFinalizer(() => application.frames.closeFx);
	return {
		updateFx: Effect.fn("ArtworkPreview.updateFx")(function* (next) {
			if (!ArtworkSchema.shape.scale.safeParse(next.scale).success) {
				return yield* Effect.fail(new Error("Preview artwork scale is invalid."));
			}
			const key = JSON.stringify([
				...next.artworkUrls.map(readMediaUrlKeyFn),
				next.effect === undefined ? undefined : readMediaUrlKeyFn(next.effect.sourceUrl),
			]);
			if (loadedKey === key) {
				artwork = next;
				yield* layoutFx;
				return;
			}
			const currentGeneration = ++generation;
			const primaryLease =
				next.artworkUrls[0] === undefined
					? undefined
					: textures.acquireFn(next.artworkUrls[0]);
			const compositeLease =
				next.artworkUrls[1] === undefined
					? undefined
					: textures.acquireFn(next.artworkUrls[1]);
			const effectLease =
				next.effect === undefined ? undefined : textures.acquireFn(next.effect.sourceUrl);
			const incoming = [
				primaryLease,
				compositeLease,
				effectLease,
			].filter((lease) => lease !== undefined);
			let adopted = false;
			yield* Effect.gen(function* () {
				const loaded = yield* Effect.all(
					[
						primaryLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
						compositeLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
						effectLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
					],
					{
						concurrency: "unbounded",
					},
				);
				if (closed || generation !== currentGeneration) return;
				primary.texture = loaded[0];
				composite.texture = loaded[1];
				effectSprite.texture = loaded[2];
				for (const lease of leases) lease.releaseFn();
				leases = incoming;
				adopted = true;
				loadedKey = key;
				artwork = next;
				yield* layoutFx;
			}).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						if (!adopted) for (const lease of incoming) lease.releaseFn();
					}),
				),
			);
		}),
	} satisfies createArtworkPreviewFx.Runtime;
});
