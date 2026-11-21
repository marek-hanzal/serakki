import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import { PlacementTestUids as U, placementTestConfig } from "../support/placementTestConfig";

const boardFn = (space: number, x: number, y: number) => ({
	space,
	position: {
		x,
		y,
	},
});
it.effect("relocates Board identities without losing passive state or Inventory contents", () =>
	Effect.gen(function* () {
		const config = structuredClone(placementTestConfig);
		config.start.initialSpaceUids = [
			U.home,
			U.room7,
		];
		for (const space of config.spaces) {
			space.width = 3;
			space.height = 3;
		}
		const setup = yield* createPlacementFixtureFx({
			config,
		});
		const source = setup.spawnFn(U.log, 0, 1),
			other = setup.spawnFn(U.log, 2, 1);
		setup.spawnFn(U.origin, 1, 1);
		setup.spawnFn(U.permit, 1, 0);
		const checkpoint = setup.readCheckpointFn(),
			inventory = ++checkpoint.identityCursor;
		checkpoint.state.spaces.push({
			id: inventory,
			ownerId: source.id,
			creatingDef: U.home,
			activeDef: U.home,
		});
		checkpoint.state.items.push({
			id: ++checkpoint.identityCursor,
			revision: ++checkpoint.identityCursor,
			itemUid: U.permit,
			location: boardFn(inventory, 0, 0),
		});
		const fixture = yield* createPlacementFixtureFx({
				config,
				checkpoint,
			}),
			before = fixture.readCheckpointFn();
		const reply = fixture.commandFn({
			op: "studio.relocateItem",
			payload: {
				itemId: source.id,
				location: boardFn(source.location.space, 0, 2),
			},
		});
		expect(reply.outcome.kind).toBe("ok");
		const after = fixture.readCheckpointFn(),
			live = after.state.items.find(({ id }) => id === source.id)!;
		expect(live).toEqual({
			...source,
			revision: before.identityCursor + 1,
			location: boardFn(source.location.space, 0, 2),
		});
		expect(live.counters?.[U.passive]?.value).toBe(7);
		expect(after.state.spaces).toEqual(before.state.spaces);
		expect(after.state.items.filter(({ id }) => id !== source.id)).toEqual(
			before.state.items.filter(({ id }) => id !== source.id),
		);
		expect(after.state.items.find(({ id }) => id === other.id)?.location).toEqual(
			other.location,
		);
		expect(after.identityCursor).toBe(before.identityCursor + 1);
		expect(reply.events).toEqual([
			{
				type: "item:placed",
				itemId: source.id,
				itemUid: U.log,
				originItemId: source.id,
				previousLocation: source.location,
				location: live.location,
			},
		]);
		const unchanged = fixture.readCheckpointFn();
		expect(
			fixture.commandFn({
				op: "studio.relocateItem",
				payload: {
					itemId: source.id,
					location: live.location,
				},
			}).outcome.kind,
		).toBe("ok");
		expect(fixture.readCheckpointFn().identityCursor).toBe(unchanged.identityCursor + 1);
		expect(
			fixture.readCheckpointFn().state.items.find(({ id }) => id === source.id)?.revision,
		).toBe(unchanged.identityCursor + 1);
	}),
);
