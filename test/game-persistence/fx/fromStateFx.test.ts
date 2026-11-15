import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { fromConfigFx } from "~/game-runtime/fx/fromConfigFx";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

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

describe("fromStateFx", () => {
	it("normalizes numeric input before gameplay reads and rejects noncanonical runtime candidates", () => {
		const loaded = GameConfigSchema.parse({
			...config,
			counters: [
				{
					uid: U.focus,
					title: "Focus",
				},
			],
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
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* fromStateFx({
					state: input,
				});
				const unnormalized = {
					...runtime,
					time: 0.00001,
					items: runtime.items.map((item) => ({
						...item,
						counters: {
							[U.focus]: {
								min: -2,
								max: 2,
								value: -1.125,
							},
						},
					})),
				};
				return {
					runtime,
					invalid: yield* checkRuntimeFx({
						runtime: unnormalized,
					}),
					unnormalized,
				};
			}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(loaded))),
		);
		expect(loaded.items[U.tree]?.counters?.[0]?.initial).toBe(-1.12);
		expect(result.runtime.time).toBe(0);
		expect(result.runtime.items.map((item) => item.counters?.[U.focus]?.value)).toEqual([
			-1.12,
			0,
		]);
		expect(Object.is(result.runtime.items[1]?.counters?.[U.focus]?.value, -0)).toBe(false);
		expect(
			fromRuntimeFn({
				runtime: result.runtime,
			}).time,
		).toBe(0);
		expect(result.invalid.issues).toEqual([
			{
				type: "game:time",
			},
			...input.items.map((item) => ({
				type: "item:counter",
				itemId: item.id,
				counterUid: U.focus,
				reason: "invalid",
			})),
		]);
		expect(result.unnormalized.time).toBe(0.00001);
		expect(input).toEqual(before);
	});

	it("round-trips gameplay state while preserving persisted runtime revisions", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const fresh = yield* fromConfigFx();
				const { currentPlaylistUid: _, ...silentState } = state;
				const silent = yield* fromStateFx({
					state: silentState,
				});
				const silentRoundTrip = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime: silent,
					}),
				});
				const firstRuntime = yield* fromStateFx({
					state,
				});
				const secondRuntime = yield* fromStateFx({
					state,
				});
				const dehydrated = fromRuntimeFn({
					runtime: firstRuntime,
				});

				return {
					fresh,
					silent,
					silentRoundTrip,
					dehydrated,
					firstRuntime,
					secondRuntime,
					resumed: (yield* advanceRuntimeStepFx(secondRuntime)).runtime,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.fresh.currentPlaylistUid).toBe(U.ambient);
		expect(result.silent).not.toHaveProperty("currentPlaylistUid");
		expect(result.silentRoundTrip).not.toHaveProperty("currentPlaylistUid");
		expect(result.firstRuntime.entrySeen).toBe(false);
		expect(result.firstRuntime.time).toBe(1079.9625);
		expect(result.resumed.time).toBe(1080);
		expect(result.dehydrated).toEqual({
			...state,
			entrySeen: false,
		});
		expect(result.firstRuntime.items.map((item) => item.revision)).toEqual(
			result.secondRuntime.items.map((item) => item.revision),
		);
	});

	it("fails when state references an unknown canonical item or active playlist", () => {
		const invalidState = StateSchema.parse({
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: 1,
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: U.start,
					activeDef: U.start,
				},
			],
			items: state.items.map((item) => {
				if (item.id !== 2) {
					return item;
				}

				return {
					...item,
					itemUid: U.missing,
				};
			}),
			jobs: [],
		});
		const result = Effect.runSync(
			Effect.result(
				fromStateFx({
					state: invalidState,
				}).pipe(
					useGameFx({
						config,
					}),
				),
			),
		);

		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) {
			expect(result.failure).toMatchObject({
				_tag: "ItemNotFoundError",
				itemUid: U.missing,
			});
		}
		const missingPlaylist = Effect.runSync(
			fromStateFx({
				state: {
					...state,
					currentPlaylistUid: U.missing,
				},
			}).pipe(
				useGameFx({
					config,
				}),
				Effect.result,
			),
		);
		expect(Result.isFailure(missingPlaylist)).toBe(true);
		if (Result.isFailure(missingPlaylist)) {
			expect(missingPlaylist.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: [
						{
							type: "music:playlist-missing",
							playlistUid: U.missing,
						},
					],
				},
			});
		}
	});

	it("rejects saved occupants excluded by loaded geometry without rewriting the save", () => {
		const home = 1;
		const invalidState = StateSchema.parse({
			...state,
			items: [
				{
					...state.items[0],
					location: {
						space: home,
						position: {
							x: 3,
							y: 2,
						},
					},
				},
				{
					...state.items[1],
					location: {
						space: home,
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					...state.items[1],
					id: 6,
					revision: 7,
					location: {
						space: home,
						position: {
							x: 0,
							y: 1,
						},
					},
				},
			],
		});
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
		const before = structuredClone(invalidState);
		const result = Effect.runSync(
			fromStateFx({
				state: invalidState,
			}).pipe(
				useGameFx({
					config: loaded,
				}),
				Effect.result,
			),
		);
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result))
			expect(result.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: invalidState.items.map((item) => ({
						type: "location:unavailable",
						itemId: item.id,
						location: item.location,
					})),
				},
			});
		expect(invalidState).toEqual(before);
	});
});

it("hydrates every runtime item with its session catalog definition", () => {
	const prepared = prepareGameConfigFn(config);
	const runtime = Effect.runSync(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, prepared)),
	);
	const canonicalTree = prepared.itemById.get(U.tree);
	expect(canonicalTree).not.toBe(config.items[U.tree]);
	const boardTree = runtime.items.find((item) => item.id === 2);
	const secondTree = runtime.items.find((item) => item.id === 4);

	expect(boardTree?.item).toBe(canonicalTree);
	expect(secondTree?.item).toBe(canonicalTree);
});

it("round-trips the active Space definition independently of startup and does not invent missing rooms", () => {
	const loadedConfig = GameConfigSchema.parse({
		...config,
		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.start,
				title: "Start",
				width: 1,
				height: 1,
				board: [],
			},
			{
				atmosphereUid: U.atmosphere,
				uid: U.active,
				title: "Active",
				width: 4,
				height: 5,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
			],
		},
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
	const runtime = Effect.runSync(
		fromStateFx({
			state: saved,
		}).pipe(
			useGameFx({
				config: loadedConfig,
			}),
		),
	);
	expect(
		fromRuntimeFn({
			runtime,
		}),
	).toEqual({
		...saved,
		entrySeen: false,
	});
	expect(
		readBoardGeometryFn({
			config: prepareGameConfigFn(loadedConfig),
			runtime,
			space: 1,
		}),
	).toMatchObject({
		width: 4,
		height: 5,
		mask: [],
	});
	expect(
		readBoardGeometryFn({
			config: prepareGameConfigFn(loadedConfig),
			runtime,
			space: Number.MAX_SAFE_INTEGER,
		}),
	).toBeUndefined();
	expect(
		runtime.items.map(({ id, location }) => ({
			id,
			location,
		})),
	).toEqual(
		saved.items.map(({ id, location }) => ({
			id,
			location,
		})),
	);
});

it("rejects a saved duplicate identity across distinct board cells during hydration", () => {
	const invalid = StateSchema.parse({
		...state,
		items: state.items.map((item) => ({
			...item,
			id: 6,
		})),
	});
	const before = structuredClone(invalid);
	const result = Effect.runSync(
		fromStateFx({
			state: invalid,
		}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config)), Effect.result),
	);

	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) {
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "item:id:duplicate",
						itemId: 6,
					},
				],
			},
		});
	}
	expect(invalid).toEqual(before);
});
