import { Effect } from "effect";

import type { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";

const readCanonicalSlotKeyFn = (location: TileActor["item"]["location"]) =>
	`board:${location.space}:${location.position.x}:${location.position.y}`;

/** Owns canonical item projections and retained actor identity for the main Three.js scene. */
export const createMainActorStoreFx = Effect.fn("createMainActorStoreFx")(() =>
	Effect.sync((): MainActorStore => {
		const actors = new Map<string, TileActor>();
		const canonicalItems = new Map<string, TileActor["item"]>();
		const canonicalOccupants = new Map<string, TileActor["item"]>();
		const exitingActors = new Set<TileActor>();
		let closed = false;

		return {
			actors,
			exitingActors,
			canonicalItems,
			destroyExitingActorFx: Effect.fn("MainActorStore.destroyExitingActorFx")((actor) =>
				Effect.gen(function* () {
					exitingActors.delete(actor);
					yield* destroyTileActorFx(actor);
				}),
			),
			readCanonicalOccupantFx: Effect.fn("MainActorStore.readCanonicalOccupantFx")(
				(location) =>
					Effect.sync(() => {
						const key = readCanonicalSlotKeyFn(location);
						return canonicalOccupants.get(key) ?? null;
					}),
			),
			replaceCanonicalItemsFx: Effect.fn("MainActorStore.replaceCanonicalItemsFx")((items) =>
				Effect.sync(() => {
					if (closed) return;
					const nextCanonicalItems = new Map<string, TileActor["item"]>();
					const nextCanonicalOccupants = new Map<string, TileActor["item"]>();
					for (const item of items) {
						if (nextCanonicalItems.has(item.id)) {
							throw new Error(
								`Canonical Three.js actor ${item.id} was projected more than once.`,
							);
						}
						nextCanonicalItems.set(item.id, item);
						const key = readCanonicalSlotKeyFn(item.location);
						const existing = nextCanonicalOccupants.get(key);
						if (existing !== undefined && existing.id !== item.id) {
							throw new Error(
								`Canonical Three.js slot ${key} is occupied by both ${existing.id} and ${item.id}.`,
							);
						}
						nextCanonicalOccupants.set(key, item);
					}
					canonicalItems.clear();
					canonicalOccupants.clear();
					for (const [itemId, item] of nextCanonicalItems) {
						canonicalItems.set(itemId, item);
					}
					for (const [key, item] of nextCanonicalOccupants) {
						canonicalOccupants.set(key, item);
					}
				}),
			),
			releaseActorFx: Effect.fn("MainActorStore.releaseActorFx")((actorId) =>
				Effect.sync(() => {
					const actor = actors.get(actorId) ?? null;
					actors.delete(actorId);
					if (actor !== null && !actor.closed) {
						if (actor.onPointerDownFn !== null) {
							actor.onPointerDownFn = null;
						}
						actor.interactive = false;
						actor.cursor = "default";
						actor.dragging = false;
						exitingActors.add(actor);
					}
					return actor;
				}),
			),
			setActorFx: Effect.fn("MainActorStore.setActorFx")(function* (actor) {
				if (closed) {
					yield* destroyTileActorFx(actor);
					return;
				}

				exitingActors.delete(actor);
				actors.set(actor.item.id, actor);
			}),
			closeFx: Effect.gen(function* () {
				if (closed) return;
				closed = true;
				yield* Array.from(
					new Set([
						...actors.values(),
						...exitingActors,
					]),
				)
					.reduce(
						(cleanupFx, actor) =>
							cleanupFx.pipe(Effect.ensuring(destroyTileActorFx(actor))),
						Effect.void,
					)
					.pipe(
						Effect.ensuring(
							Effect.sync(() => {
								actors.clear();
								canonicalItems.clear();
								canonicalOccupants.clear();
								exitingActors.clear();
							}),
						),
					);
			}),
		};
	}),
);
