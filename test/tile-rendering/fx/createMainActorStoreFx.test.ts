import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";

const board = (
	x: number,
	y: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
) =>
	({
		scope: "board",
		space,
		position: {
			x,
			y,
		},
	}) as const;

const otherBoard = (x: number) =>
	({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
		position: {
			x,
			y: 0,
		},
	}) as const;

const item = (
	id: string,
	location: TileActorItem["location"],
	revision = `revision:${id}:1`,
): TileActorItem => ({
	id,
	itemUid: id,

	location,
	ui: "simple",
	primaryAction: {
		kind: "none",
	},
	revision,
	running: false,
	artworkScale: 0.8,
	material: createTestArtworkMaterial(`resource:${id}`),
});

describe("main canonical occupancy", () => {
	it("destroys every retained actor and clears occupancy after native destruction fails", () => {
		const store = Effect.runSync(createMainActorStoreFx());
		const first = createDragActor(item("runtime:first", board(0, 0)));
		const second = createDragActor(item("runtime:second", board(1, 0)));
		const exiting = createDragActor(item("runtime:exiting", board(2, 0)));
		const failure = new Error("native actor destruction failed");
		const destroyFirst = vi.spyOn(first.container, "destroy").mockImplementation(() => {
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
		expect(second.container.destroyed).toBe(true);
		expect(exiting.container.destroyed).toBe(true);
		expect(store.actors.size).toBe(0);
		expect(store.exitingActors.size).toBe(0);
		expect(store.canonicalItems.size).toBe(0);
		expect(Effect.runSync(store.readCanonicalOccupantFx(first.item.location))).toBeNull();
	});

	it("rejects impossible duplicate occupancy without publishing a partial replacement", () => {
		const store = Effect.runSync(createMainActorStoreFx());
		const retained = item("runtime:retained", board(0, 0));
		Effect.runSync(
			store.replaceCanonicalItemsFx([
				retained,
			]),
		);

		const replacement = Effect.runSync(
			Effect.exit(
				store.replaceCanonicalItemsFx([
					item("runtime:a", board(1, 0)),
					item("runtime:b", board(1, 0)),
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
					item("runtime:duplicate", board(1, 0)),
					item("runtime:duplicate", otherBoard(1)),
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
			"runtime:old",
			board(
				0,
				0,
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			),
		);
		const nextSpace = item(
			"runtime:next",
			board(
				0,
				0,
				readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			),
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
