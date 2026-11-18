import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	PlacementTestUids as U,
	configuredDrop,
	placementTestConfig,
	boardLocation,
} from "../support/placementTestConfig";

it("rejects insufficient enabled-cell capacity before allocating identities", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = structuredClone(placementTestConfig);
				config.start.initialSpaceUids = [
					U.home,
					U.remote,
				];
				for (const space of config.spaces) {
					space.width = 5;
					space.mask = [
						{
							x: 4,
							y: 0,
						},
					];
				}
				const rejected = yield* createPlacementFixtureFx({
					config,
					outcome: [
						configuredDrop({
							itemUid: U.boardOnly,
							placement: "drop",
							quantity: 3,
						}),
					],
				});
				const origin = rejected.spawnFn(U.origin, 0);
				rejected.spawnFn(U.blocker, 1);
				const remote = rejected
					.readCheckpointFn()
					.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)!;
				rejected.spawnFn(U.blocker, 3, 0, remote.id);
				const before = rejected.readCheckpointFn();
				expect(rejected.stepFn().outcome.kind).toBe("ok");
				const blocked = rejected.readCheckpointFn();
				expect(blocked.identityCursor).toBe(before.identityCursor);
				expect(blocked.random).toEqual(before.random);
				expect(blocked.state.items).toEqual(before.state.items);
				const accepted = yield* createPlacementFixtureFx({
					config,
					checkpoint: blocked,
					outcome: [
						configuredDrop({
							itemUid: U.boardOnly,
							placement: "drop",
							quantity: 2,
						}),
					],
				});
				expect(accepted.stepFn().outcome.kind).toBe("ok");
				const after = accepted.readCheckpointFn();
				expect(
					after.state.items
						.filter(({ itemUid }) => itemUid === U.boardOnly)
						.map(({ location }) => location),
				).toEqual([
					boardLocation(2, origin.location.space),
					boardLocation(3, origin.location.space),
				]);
				expect(after.identityCursor).toBe(before.identityCursor + 4);
				expect(after.random).toEqual(before.random);
			}),
		),
	);
});
it("places one random spawn on enabled cells beyond occupants with exact entropy", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = structuredClone(placementTestConfig);
				for (const space of config.spaces) {
					space.width = 3;
					space.height = 3;
					space.mask = [
						{
							x: 0,
							y: 1,
						},
					];
				}
				const setup = yield* createPlacementFixtureFx({
					config,
					outcome: [
						configuredDrop({
							itemUid: U.boardOnly,
							placement: "random",
							quantity: 1,
						}),
					],
				});
				const origin = setup.spawnFn(U.origin, 1, 1);
				setup.spawnFn(U.blocker, 1, 0);
				const before = setup.readCheckpointFn();
				before.random = [
					0,
					2856932046,
					0,
					0,
				];
				const fixture = yield* createPlacementFixtureFx({
					config: serializeGameConfigFn(setup.config),
					checkpoint: before,
				});
				expect(fixture.stepFn().outcome.kind).toBe("ok");
				const after = fixture.readCheckpointFn();
				expect(
					after.state.items.find(({ itemUid }) => itemUid === U.boardOnly),
				).toMatchObject({
					id: before.identityCursor + 1,
					revision: before.identityCursor + 2,
					location: {
						space: origin.location.space,
						position: {
							x: 2,
							y: 1,
						},
					},
				});
				expect(after.identityCursor).toBe(before.identityCursor + 2);
				expect(after.random).toEqual([
					2856932046,
					2856932046,
					2460326912,
					1251374418,
				]);
			}),
		),
	);
});
