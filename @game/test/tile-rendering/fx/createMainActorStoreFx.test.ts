import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
const ActorIds = {
	retained: 10075,
	a: 10019,
	b: 10020,
	duplicate: 10076,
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
});
