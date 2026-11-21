import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";

it.effect("initializes separate named Spaces with independent item identities and dimensions", () =>
	Effect.gen(function* () {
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
				timeOfDayMs: 21_600_000,
				currentSpaceUid: U.start,
				initialSpaceUids: [
					U.start,
					U.logs,
				],
			},
		});
		const fixture = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(config),
		});
		const state = fixture.readCheckpointFn().state;
		expect(state.items).toHaveLength(2);
		expect(state.timeOfDayMs).toBe(21_600_000);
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
			fixture.spawnFn(U.log, 1, 0, room.id);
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
);
it.effect("rejects an already populated runtime without changing it", () =>
	Effect.gen(function* () {
		const fixture = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(startTestConfig),
		});
		fixture.resultFn(
			fixture.commandFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.tree,
				},
			}),
		);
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
);
it.effect("rolls back the complete start when an initial Space item cannot resolve", () =>
	Effect.gen(function* () {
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
				timeOfDayMs: 43_200_000,
				currentSpaceUid: U.missingSpace,
				initialSpaceUids: [
					U.missingSpace,
				],
			},
		});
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
);
