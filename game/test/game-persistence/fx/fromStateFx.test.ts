import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect, Result } from "effect";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { describe, expect, it } from "vitest";
const U = {
	tree: 11,
	start: 21,
	room9: 22,
	active: 23,
	atmosphere: 31,
	hero: 41,
	artwork: 51,
	material: 61,
	focus: 71,
	ambient: 81,
	missing: 99,
} as const;
const config = GameConfigSchema.parse({
	groups: [],
	counters: [
		{
			uid: U.focus,
			title: "Focus",
		},
	],
	materials: [
		createTestMaterial(U.material, U.artwork, "artwork:tree"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:test",
		title: "Test game",
		defaultSpaceSize: {
			width: 3,
			height: 3,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
		],
	},
	music: {
		defaultPlaylistUid: U.ambient,

		playlists: {
			[U.ambient]: {
				title: "Ambient",
				tracks: [],
			},
		},
	},
	items: {
		[U.tree]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			}),
			uid: U.tree,
			title: "Tree",
			description: "A living tree.",
			artwork: {
				scale: 0.8,
				materialUid: U.material,
			},
		},
	},
	spaces: [
		{
			uid: U.start,
			title: "start",
			width: 3,
			height: 3,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.room9,
			title: "room-9",
			width: 3,
			height: 3,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
});

const state = StateSchema.parse({
	time: 1079.9625,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: 1,
	currentPlaylistUid: U.ambient,
	spaces: [
		{
			id: 1,
			ownerId: 0,
			creatingDef: U.start,
			activeDef: U.start,
		},
	],
	items: [
		{
			id: 2,
			revision: 3,
			itemUid: U.tree,
			location: {
				space: 1,
				position: {
					x: 1,
					y: 2,
				},
			},
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.tree,
			location: {
				space: 1,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	],

	jobs: [],
});

const checkpointFn = <State>(state: State) => ({
	sequence: 11,
	identityCursor: 1_000_000,
	random: [
		1,
		2,
		3,
		4,
	] satisfies GameRandomStateSchema.Type,
	state,
});
const admitFx = (state: unknown, loaded = config) =>
	readEngineAdmissionFx({
		config: prepareGameConfigFn(loaded),
		checkpoint: checkpointFn(state),
	});

describe("C++ State admission", () => {
	it("normalizes raw numeric input before gameplay reads without rewriting the caller", async () => {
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
		const before = structuredClone(input);
		const result = await Effect.runPromise(admitFx(input, loaded));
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
		expect(input).toEqual(before);
	});
	it("round-trips exact revisions, saved time and playlist absence without reapplying fresh defaults", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const prepared = prepareGameConfigFn(config);
					const fresh = yield* createEngineFixtureFx({
						config: prepared,
						preferences: {
							cheats: false,
							simpleMode: false,
						},
					});
					expect(
						fresh.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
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
					expect(
						second.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(second.readCheckpointFn().state.time).toBe(1080);
					expect(
						second.readCheckpointFn().state.items.map((item) => item.revision),
					).toEqual(state.items.map((item) => item.revision));
				}),
			),
		);
	});
	it("rejects an unknown Item or active playlist with exact deciding references", async () => {
		const unknown = await Effect.runPromise(
			admitFx({
				...state,
				items: state.items.map((item, index) =>
					index === 0
						? {
								...item,
								itemUid: U.missing,
							}
						: item,
				),
			}),
		);
		expect(unknown).toMatchObject({
			_tag: "Failure",
			failure: [
				EngineErrorCode.ItemNotFoundError,
				[
					Skb2.FailureField.itemUid,
					U.missing,
				],
			],
		});
		const playlist = await Effect.runPromise(
			admitFx({
				...state,
				currentPlaylistUid: U.missing,
			}),
		);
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
	});
	it("rejects excluded saved occupants in input order without rewriting the save", async () => {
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
		const before = structuredClone(invalid);
		expect(await Effect.runPromise(admitFx(invalid, loaded))).toMatchObject({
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
		expect(invalid).toEqual(before);
	});
	it("restores active geometry independently of startup without inventing missing rooms", async () => {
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
		const result = await Effect.runPromise(admitFx(saved, loaded));
		expect(Result.isSuccess(result)).toBe(true);
		if (!Result.isSuccess(result)) throw new Error("Active geometry restore was rejected.");
		expect(CheckpointSchema.parse(result.success).state).toEqual({
			...saved,
			entrySeen: false,
		});
		const missing = {
			...saved,
			currentSpace: U.start,
		};
		expect(await Effect.runPromise(admitFx(missing, loaded))).toMatchObject({
			_tag: "Failure",
			failure: {
				code: EngineErrorCode.InvalidRuntime,
			},
		});
	});
	it("rejects duplicate saved identities across distinct Board cells without changing the caller", async () => {
		const invalid = {
			...state,
			items: state.items.map((item) => ({
				...item,
				id: 6,
			})),
		};
		const before = structuredClone(invalid);
		expect(await Effect.runPromise(admitFx(invalid))).toMatchObject({
			_tag: "Failure",
			failure: {
				code: EngineErrorCode.InvalidRuntime,
			},
		});
		expect(invalid).toEqual(before);
	});
});
