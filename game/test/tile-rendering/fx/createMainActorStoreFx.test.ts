import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";
const ActorIds = {
	first: 10022,
	second: 10023,
	exiting: 10074,
	retained: 10075,
	a: 10019,
	b: 10020,
	duplicate: 10076,
	old: 10077,
	next: 10078,
};

const SurfaceIds = {
	home: 9001,
	remote: 9002,
};

const board = (x: number, y: number, space = SurfaceIds.home) =>
	({
		space,
		position: {
			x,
			y,
		},
	}) as const;

const otherBoard = (x: number) =>
	({
		space: SurfaceIds.remote,
		position: {
			x,
			y: 0,
		},
	}) as const;

const item = (
	id: number,
	location: TileActorItem["location"],
	material: TileActorItem["material"],
): TileActorItem => ({
	id,
	itemUid: 501,

	location,

	shortcutAvailable: false,
	running: false,
	artworkScale: 0.8,
	material,
});

describe("main canonical occupancy", () => {
	it("destroys every retained actor and clears occupancy after native destruction fails", () => {
		const store = Effect.runSync(createMainActorStoreFx());
		const first = createDragActor(
			item(
				ActorIds.first,
				board(0, 0),
				createTestArtworkMaterial({
					materialUid: 301,
					artworkUid: 302,
					albedo: "resource:runtime:first",
				}),
			),
		);
		const second = createDragActor(
			item(
				ActorIds.second,
				board(1, 0),
				createTestArtworkMaterial({
					materialUid: 303,
					artworkUid: 304,
					albedo: "resource:runtime:second",
				}),
			),
		);
		const exiting = createDragActor(
			item(
				ActorIds.exiting,
				board(2, 0),
				createTestArtworkMaterial({
					materialUid: 305,
					artworkUid: 306,
					albedo: "resource:runtime:exiting",
				}),
			),
		);
		const failure = new Error("native actor destruction failed");
		const destroyFirst = vi
			.spyOn(first.progressBar.geometry, "dispose")
			.mockImplementation(() => {
				throw failure;
			});
		for (const actor of [
			first,
			second,
			exiting,
		])
			Effect.runSync(store.setActorFx(actor));
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				first.item,
				second.item,
				exiting.item,
			]),
		);
		Effect.runSync(store.releaseActorFx(exiting.item.id));
		// Reclaiming the exact physical actor transfers its one lease back to the live map.
		Effect.runSync(store.releaseActorFx(first.item.id));
		Effect.runSync(store.setActorFx(first));
		expect(store.exitingActors.has(first)).toBe(false);
		expect(store.actors.get(first.item.id)).toBe(first);
		const result = Effect.runSyncExit(store.closeFx);
		expect(Exit.isFailure(result)).toBe(true);
		if (Exit.isFailure(result)) {
			const defects = result.cause.reasons.filter(Cause.isDieReason);
			expect(defects).toHaveLength(1);
			expect(defects[0]?.defect).toBe(failure);
		}
		expect(destroyFirst).toHaveBeenCalledOnce();
		expect(second.closed).toBe(true);
		expect(exiting.closed).toBe(true);
		expect(store.actors.size).toBe(0);
		expect(store.exitingActors.size).toBe(0);
		expect(store.canonicalItems.size).toBe(0);
		expect(Effect.runSync(store.readCanonicalOccupantFx(first.item.location))).toBeNull();
	});

	it("rejects impossible duplicate occupancy without publishing a partial replacement", () => {
		const store = Effect.runSync(createMainActorStoreFx());
		const retained = item(
			ActorIds.retained,
			board(0, 0),
			createTestArtworkMaterial({
				materialUid: 307,
				artworkUid: 308,
				albedo: "resource:runtime:retained",
			}),
		);
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				retained,
			]),
		);

		const replacement = Effect.runSync(
			Effect.exit(
				store.replaceCanonicalItemsFx([
					item(
						ActorIds.a,
						board(1, 0),
						createTestArtworkMaterial({
							materialUid: 309,
							artworkUid: 310,
							albedo: "resource:runtime:a",
						}),
					),
					item(
						ActorIds.b,
						board(1, 0),
						createTestArtworkMaterial({
							materialUid: 311,
							artworkUid: 312,
							albedo: "resource:runtime:b",
						}),
					),
				]),
			),
		);

		expect(Exit.isFailure(replacement)).toBe(true);
		expect(Effect.runSync(store.readCanonicalOccupantFx(board(0, 0)))).toBe(retained);
		expect(Effect.runSync(store.readCanonicalOccupantFx(board(1, 0)))).toBeNull();
		expect(Array.from(store.canonicalItems.values())).toEqual([
			retained,
		]);

		const duplicateIdentity = Effect.runSync(
			Effect.exit(
				store.replaceCanonicalItemsFx([
					item(
						ActorIds.duplicate,
						board(1, 0),
						createTestArtworkMaterial({
							materialUid: 313,
							artworkUid: 314,
							albedo: "resource:runtime:duplicate",
						}),
					),
					item(
						ActorIds.duplicate,
						otherBoard(1),
						createTestArtworkMaterial({
							materialUid: 313,
							artworkUid: 314,
							albedo: "resource:runtime:duplicate",
						}),
					),
				]),
			),
		);
		expect(Exit.isFailure(duplicateIdentity)).toBe(true);
		expect(Effect.runSync(store.readCanonicalOccupantFx(board(0, 0)))).toBe(retained);
		expect(Effect.runSync(store.readCanonicalOccupantFx(board(1, 0)))).toBeNull();
		expect(Effect.runSync(store.readCanonicalOccupantFx(otherBoard(1)))).toBeNull();
	});

	it("clears old-space and teardown occupancy with the canonical projection", () => {
		const store = Effect.runSync(createMainActorStoreFx());
		const oldSpace = item(
			ActorIds.old,
			board(0, 0, SurfaceIds.home),
			createTestArtworkMaterial({
				materialUid: 315,
				artworkUid: 316,
				albedo: "resource:runtime:old",
			}),
		);
		const nextSpace = item(
			ActorIds.next,
			board(0, 0, SurfaceIds.remote),
			createTestArtworkMaterial({
				materialUid: 317,
				artworkUid: 318,
				albedo: "resource:runtime:next",
			}),
		);
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				oldSpace,
			]),
		);
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				nextSpace,
			]),
		);

		expect(Effect.runSync(store.readCanonicalOccupantFx(oldSpace.location))).toBeNull();
		expect(Effect.runSync(store.readCanonicalOccupantFx(nextSpace.location))).toBe(nextSpace);

		Effect.runSync(store.closeFx);
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				oldSpace,
			]),
		);
		expect(Effect.runSync(store.readCanonicalOccupantFx(nextSpace.location))).toBeNull();
		expect(Effect.runSync(store.readCanonicalOccupantFx(oldSpace.location))).toBeNull();
		expect(store.canonicalItems.size).toBe(0);
	});
});
