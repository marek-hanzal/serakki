// @vitest-environment jsdom
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	projectionProbeState as projectionState,
	transition,
} from "./createMainReconcilerFx.test/fixture";
const ActorIds = {
	bird: 10037,
	retired: 10038,
	otherBird: 10039,
};

const Uids = {
	pressScene: 1023,
	anotherTake: 1024,
};

const SurfaceIds = {
	home: 9001,
	remote: 9002,
};

describe("main reconciliation / external visible identity", () => {
	it("locates only live canonical actors, pins an exact identity and retires its listener", () => {
		const item = createItem(ActorIds.bird, boardLocation);
		const actor = createActor(item);
		projectionState.main = [
			item,
		];
		const snapshot: GameSceneFrame = transition(1);
		snapshot.board.spaceUid = Uids.pressScene;
		const harness = createReconcilerHarness({
			actor,
		});
		Effect.runSync(harness.reconciler.hydrateFx(snapshot));
		// The visible center includes the actual parent transform and grab pivot.
		harness.layer.position.set(100, 50, 0);
		harness.layer.scale.setScalar(2);
		harness.layer.add(actor.container);
		actor.grabOffset.set(10, 20);
		const retired = createActor(createItem(ActorIds.retired, boardLocation));
		harness.actors.set(retired.item.id, retired);
		const duplicate = createActor(
			createItem(ActorIds.otherBird, {
				...boardLocation,
				position: {
					x: 6,
					y: 0,
				},
			}),
		);
		harness.actors.set(duplicate.item.id, duplicate);
		harness.canonicalItems.set(duplicate.item.id, duplicate.item);
		const query = (overrides: Partial<Omit<LocateRequestSchema.Type, "replyFn">> = {}) => {
			const replies: (LocatedItemSchema.Type | null)[] = [];
			harness.canvas.dispatchEvent(
				new CustomEvent(LocateEvent, {
					detail: {
						space: SurfaceIds.home,
						spaceUid: Uids.pressScene,
						itemUid: item.itemUid,
						near: {
							x: 0.5,
							y: 0.5,
						},
						...overrides,
						replyFn: (location: LocatedItemSchema.Type | null) =>
							replies.push(location),
					} satisfies LocateRequestSchema.Type,
				}),
			);
			return replies;
		};
		try {
			expect(query()).toEqual([
				{
					itemId: item.id,
					itemUid: item.itemUid,
					x: expect.closeTo(320 / 1280, 12),
					y: expect.closeTo(290 / 720, 12),
					cell: {
						x: 0,
						y: 0,
					},
					moving: false,
				},
			]);
			expect(
				query({
					near: {
						x: 6.5,
						y: 0.5,
					},
				})[0]?.itemId,
			).toBe(duplicate.item.id);
			harness.canonicalItems.set(item.id, {
				...item,
				location: {
					...boardLocation,
					position: {
						x: 3,
						y: 0,
					},
				},
			});
			expect(
				query({
					itemId: item.id,
				})[0]?.cell,
			).toEqual({
				x: 3,
				y: 0,
			});

			expect(
				query({
					itemId: retired.item.id,
				}),
			).toEqual([
				null,
			]);
			expect(
				query({
					space: SurfaceIds.remote,
				}),
			).toEqual([
				null,
			]);
			expect(
				query({
					spaceUid: Uids.anotherTake,
				}),
			).toEqual([
				null,
			]);
			Effect.runSync(
				harness.animator.animateFx({
					actor,
					channel: "pose",
					durationMs: 100,
					readPoseFn: () => ({
						scale: actor.container.scale.x,
						x: 80,
						y: actor.container.position.y,
					}),
				}),
			);
			expect(query()[0]?.moving).toBe(true);
			harness.canonicalItems.delete(item.id);
			expect(
				query({
					itemId: item.id,
				}),
			).toEqual([
				null,
			]);
			Effect.runSync(harness.reconciler.closeFx);
			expect(query()).toEqual([]);
		} finally {
			Effect.runSync(harness.reconciler.closeFx);
		}
	});
});
