// long-file: 295 lines; C++ State admission owns numeric normalization, exact restore round trips and its deciding rejections.
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect, Result } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { admitFx, checkpointFn, config, state, U } from "./fromStateFx.test/fixture";
describe("C++ State admission", () => {
	it.effect("normalizes raw numeric input before gameplay reads", () =>
		Effect.gen(function* () {
			const loaded = GameConfigSchema.parse({
				...config,
				items: {
					[U.tree]: {
						...config.items[U.tree],
						counters: [
							{
								uid: U.focus,
								initial: -1.125,
								min: -2,
								max: 2,
							},
						],
					},
				},
			});
			const input = {
				...state,
				time: 1439.9999999999998,
				items: state.items.map((item, index) => ({
					...item,
					counters: {
						[U.focus]: {
							min: -2,
							max: 2,
							value: index === 0 ? -1.125 : -0.005,
						},
					},
				})),
			};
			const result = yield* admitFx(input, loaded);
			expect(Result.isSuccess(result)).toBe(true);
			if (!Result.isSuccess(result)) throw new Error("Numeric restore was rejected.");
			// Assert raw decoded numbers before the normalizing public State schema runs.
			expect(result.success).toMatchObject({
				state: {
					time: 0,
					items: [
						{
							counters: {
								[U.focus]: {
									min: -2,
									max: 2,
									value: -1.12,
								},
							},
						},
						{
							counters: {
								[U.focus]: {
									min: -2,
									max: 2,
									value: 0,
								},
							},
						},
					],
				},
			});
			const value = CheckpointSchema.parse(result.success);
			expect(Object.is(value.state.items[1]?.counters?.[U.focus]?.value, -0)).toBe(false);
			expect(loaded.items[U.tree]?.counters?.[0]?.initial).toBe(-1.12);
		}),
	);
	it.effect(
		"round-trips exact revisions, saved time and playlist absence without reapplying fresh defaults",
		() =>
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const fresh = yield* createStartedEngineFixtureFx({
					config: prepared,
					preferences: {
						cheats: false,
						simpleMode: false,
					},
				});
				expect(fresh.readCheckpointFn().state.currentPlaylistUid).toBe(U.ambient);
				const { currentPlaylistUid: _, ...silent } = state;
				const silentResult = yield* admitFx(silent);
				expect(Result.isSuccess(silentResult)).toBe(true);
				if (!Result.isSuccess(silentResult))
					throw new Error("Silent restore was rejected.");
				expect(CheckpointSchema.parse(silentResult.success).state).not.toHaveProperty(
					"currentPlaylistUid",
				);
				const first = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: checkpointFn(state),
					},
					preferences: {
						cheats: false,
						simpleMode: false,
					},
				});
				const second = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: first.readCheckpointFn(),
					},
					preferences: {
						cheats: false,
						simpleMode: false,
					},
				});
				expect(second.readCheckpointFn()).toEqual(first.readCheckpointFn());
				expect(first.readCheckpointFn().state).toEqual({
					...state,
					entrySeen: false,
				});
				second.resultFn(second.advanceFn());
				expect(second.readCheckpointFn().state.time).toBe(1080);
				expect(second.readCheckpointFn().state.items.map((item) => item.revision)).toEqual(
					state.items.map((item) => item.revision),
				);
			}),
	);
	it.effect("rejects an unknown Item or active playlist with exact deciding references", () =>
		Effect.gen(function* () {
			const unknown = yield* admitFx({
				...state,
				items: state.items.map((item, index) =>
					index === 0
						? {
								...item,
								itemUid: U.missing,
							}
						: item,
				),
			});
			expect(unknown).toMatchObject({
				_tag: "Failure",
				failure: [
					EngineErrorCode.ItemNotFoundError,
					[
						Skb3.FailureField.itemUid,
						U.missing,
					],
				],
			});
			const playlist = yield* admitFx({
				...state,
				currentPlaylistUid: U.missing,
			});
			expect(playlist).toMatchObject({
				_tag: "Failure",
				failure: {
					code: EngineErrorCode.RuntimeInvalidError,
					result: {
						issues: [
							{
								type: "music:playlist-missing",
								playlistUid: U.missing,
							},
						],
					},
				},
			});
		}),
	);
	it.effect("rejects excluded saved occupants in input order", () =>
		Effect.gen(function* () {
			const first = state.items[0],
				second = state.items[1];
			if (!first || !second) throw new Error("Missing saved Items.");
			const invalid = {
				...state,
				items: [
					{
						...first,
						location: {
							space: 1,
							position: {
								x: 3,
								y: 2,
							},
						},
					},
					second,
					{
						...second,
						id: 6,
						revision: 7,
						location: {
							space: 1,
							position: {
								x: 0,
								y: 1,
							},
						},
					},
				],
			};
			const loaded = GameConfigSchema.parse({
				...config,
				spaces: config.spaces.map((space) => ({
					...space,
					mask: [
						{
							x: 0,
							y: 0,
						},
						{
							x: 0,
							y: 1,
						},
					],
				})),
			});
			expect(yield* admitFx(invalid, loaded)).toMatchObject({
				_tag: "Failure",
				failure: {
					code: EngineErrorCode.RuntimeInvalidError,
					result: {
						issues: invalid.items.map((item) => ({
							type: "location:unavailable",
							itemId: item.id,
							location: item.location,
						})),
					},
				},
			});
		}),
	);
	it.effect(
		"restores active geometry independently of startup without inventing missing rooms",
		() =>
			Effect.gen(function* () {
				const loaded = GameConfigSchema.parse({
					...config,
					spaces: [
						{
							...config.spaces[0],
							uid: U.start,
							width: 1,
							height: 1,
						},
						{
							...config.spaces[0],
							uid: U.active,
							width: 4,
							height: 5,
						},
					],
				});
				const saved = {
					...state,
					spaces: [
						{
							id: 1,
							ownerId: 0,
							creatingDef: U.start,
							activeDef: U.active,
						},
					],
				};
				const result = yield* admitFx(saved, loaded);
				expect(Result.isSuccess(result)).toBe(true);
				if (!Result.isSuccess(result))
					throw new Error("Active geometry restore was rejected.");
				expect(CheckpointSchema.parse(result.success).state).toEqual({
					...saved,
					entrySeen: false,
				});
				const missing = {
					...saved,
					currentSpace: U.start,
				};
				expect(yield* admitFx(missing, loaded)).toMatchObject({
					_tag: "Failure",
					failure: {
						code: EngineErrorCode.InvalidRuntime,
					},
				});
			}),
	);
});
