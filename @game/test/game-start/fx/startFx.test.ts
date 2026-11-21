// long-file: 261 lines; the game.start command owns initial Space creation and admission of the empty runtime.
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

it("initializes separate named Spaces with independent item identities and dimensions", async () => {
	const config = GameConfigSchema.parse({
		...startTestConfig,
		spaces: [
			U.start,
			U.logs,
		].map((uid) => ({
			uid,
			title: "Room",
			atmosphereUid: U.atmosphere,
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.log,
					x: 0,
					y: 0,
				},
			],
		})),
		start: {
			time: 360,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
				U.logs,
			],
		},
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					fixture.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const state = fixture.readCheckpointFn().state;
				expect(state.items).toHaveLength(2);
				expect(state.time).toBe(360);
				expect(new Set(state.items.map(({ id }) => id)).size).toBe(2);
				expect(state.spaces).toEqual(
					[
						U.start,
						U.logs,
					].map((uid, index) => ({
						id: state.items[index]!.location.space,
						ownerId: 0,
						creatingDef: uid,
						activeDef: uid,
					})),
				);
				expect(state.items.map(({ location }) => location.position)).toEqual([
					{
						x: 0,
						y: 0,
					},
					{
						x: 0,
						y: 0,
					},
				]);
				for (const room of state.spaces) {
					expect(
						fixture.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.log,
								origin: {
									space: room.id,
									position: {
										x: 1,
										y: 0,
									},
								},
							},
						}).outcome.kind,
					).toBe("ok");
					expect(
						fixture.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.log,
								origin: {
									space: room.id,
									position: {
										x: 2,
										y: 0,
									},
								},
							},
						}).outcome.kind,
					).toBe("error");
				}
			}),
		),
	);
});
it("rejects an already populated runtime without changing it", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(startTestConfig),
				});
				fixture.commandFn({
					op: "game.start",
					payload: {},
				});
				expect(
					fixture.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.tree,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = fixture.readCheckpointFn();
				const reply = fixture.commandFn({
					op: "game.start",
					payload: {},
				});
				expect(reply.outcome).toEqual({
					kind: "error",
					error: [
						EngineErrorCode.RuntimeNotEmptyError,
						[
							Skb3.FailureField.itemCount,
							2,
						],
					],
				});
				expect(reply.events).toEqual([]);
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
		),
	);
});
it("rolls back the complete start when an initial Space item cannot resolve", async () => {
	const config = GameConfigSchema.parse({
		...startTestConfig,
		spaces: [
			{
				uid: U.missingSpace,
				title: "Missing",
				atmosphereUid: U.atmosphere,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: U.tree,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.missingItem,
						x: 1,
						y: 0,
					},
				],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.missingSpace,
			initialSpaceUids: [
				U.missingSpace,
			],
		},
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				const before = fixture.readCheckpointFn();
				const reply = fixture.commandFn({
					op: "game.start",
					payload: {},
				});
				expect(reply.outcome).toEqual({
					kind: "error",
					error: [
						EngineErrorCode.ItemNotFoundError,
						[
							Skb3.FailureField.itemUid,
							U.missingItem,
						],
					],
				});
				expect(reply.events).toEqual([]);
				const after = fixture.readCheckpointFn();
				expect(after.state).toEqual(before.state);
				expect(after.sequence).toBe(before.sequence);
				expect(after.random).toEqual(before.random);
				expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
			}),
		),
	);
});
it("serializes concurrent start attempts against one empty runtime", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(startTestConfig),
				});
				const attempts = yield* Effect.all(
					[
						0,
						1,
					].map(() =>
						Effect.sync(() =>
							fixture.commandFn({
								op: "game.start",
								payload: {},
							}),
						),
					),
					{
						concurrency: "unbounded",
					},
				);
				expect(attempts.filter(({ outcome }) => outcome.kind === "ok")).toHaveLength(1);
				expect(
					attempts
						.filter(({ outcome }) => outcome.kind === "error")
						.map(({ outcome }) => outcome),
				).toEqual([
					{
						kind: "error",
						error: [
							EngineErrorCode.RuntimeNotEmptyError,
							[
								Skb3.FailureField.itemCount,
								1,
							],
						],
					},
				]);
				expect(fixture.readCheckpointFn().state.items).toHaveLength(1);
				expect(fixture.readCheckpointFn().sequence).toBe(1);
			}),
		),
	);
});
