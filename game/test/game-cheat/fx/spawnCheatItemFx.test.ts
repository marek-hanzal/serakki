import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";

describe("Cheat item spawning", () => {
	it("uses ordinary nearest-free Drop from occupied, masked and outside anchors and rolls back a full Board", async () => {
		const config = createJobTestConfig();
		for (const space of config.spaces)
			space.mask = [
				{
					x: 3,
					y: 1,
				},
			];
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						space = fixture.readCheckpointFn().state.currentSpace,
						locations = [
							{
								x: 2,
								y: 1,
							},
							{
								x: 2,
								y: 1,
							},
							{
								x: 3,
								y: 1,
							},
							{
								x: 5,
								y: 1,
							},
						].map(
							(position) =>
								StateItemSchema.parse(
									fixture.resultFn(
										fixture.commandFn({
											op: "cheat.spawnItem",
											payload: {
												itemUid: U.water,
												origin: {
													space,
													position,
												},
											},
										}),
									),
								).location,
						);
					expect(locations).toEqual([
						{
							space,
							position: {
								x: 2,
								y: 1,
							},
						},
						{
							space,
							position: {
								x: 2,
								y: 0,
							},
						},
						{
							space,
							position: {
								x: 3,
								y: 0,
							},
						},
						{
							space,
							position: {
								x: 4,
								y: 1,
							},
						},
					]);
					for (let i = 0; i < 5; i++)
						fixture.resultFn(
							fixture.commandFn({
								op: "cheat.spawnItem",
								payload: {
									itemUid: U.water,
								},
							}),
						);
					const before = fixture.readCheckpointFn();
					expect(
						fixture.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.water,
								origin: {
									space,
									position: {
										x: 2,
										y: 1,
									},
								},
							},
						}).outcome,
					).toMatchObject({
						kind: "error",
						error: [
							EngineErrorCode.PlacementUnavailableError,
							[
								Skb2.FailureField.reason,
								"board:full",
							],
						],
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
	it("authorizes standard Board placement only from the current Cheat mode", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(createJobTestConfig());
					fixture.resultFn(
						fixture.commandFn({
							op: "session.preferences",
							payload: {
								cheats: false,
								simpleMode: false,
							},
						}),
					);
					const before = fixture.readCheckpointFn();
					expect(
						fixture.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.water,
							},
						}).outcome,
					).toMatchObject({
						kind: "error",
						error: {
							code: EngineErrorCode.CheatModeDisabledError,
						},
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
					fixture.resultFn(
						fixture.commandFn({
							op: "session.preferences",
							payload: {
								cheats: true,
								simpleMode: false,
							},
						}),
					);
					const spawned = StateItemSchema.parse(
						fixture.resultFn(
							fixture.commandFn({
								op: "cheat.spawnItem",
								payload: {
									itemUid: U.water,
								},
							}),
						),
					);
					expect(spawned.itemUid).toBe(U.water);
					expect(fixture.readCheckpointFn().state.items).toContainEqual(spawned);
					expect(fixture.readCheckpointFn().state.cheats.everEnabled).toBe(true);
				}),
			),
		);
	});
	it("authorizes item removal from the current Game Cheat mode", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(createJobTestConfig()),
						spawned = fixture.spawnFn(U.water, 0);
					fixture.resultFn(
						fixture.commandFn({
							op: "session.preferences",
							payload: {
								cheats: false,
								simpleMode: false,
							},
						}),
					);
					const before = fixture.readCheckpointFn();
					const removeFn = () =>
						fixture.commandFn({
							op: "cheat.removeItem",
							payload: {
								origin: {
									kind: "tool",
								},
								item: {
									itemId: spawned.id,
									revision: spawned.revision,
								},
							},
						});
					expect(removeFn().outcome).toMatchObject({
						kind: "error",
						error: {
							code: EngineErrorCode.CheatModeDisabledError,
						},
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
					fixture.resultFn(
						fixture.commandFn({
							op: "session.preferences",
							payload: {
								cheats: true,
								simpleMode: false,
							},
						}),
					);
					fixture.resultFn(removeFn());
					expect(
						fixture.readCheckpointFn().state.items.some(({ id }) => id === spawned.id),
					).toBe(false);
				}),
			),
		);
	});
});
