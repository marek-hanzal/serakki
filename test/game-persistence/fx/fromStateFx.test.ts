import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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

const config = GameConfigSchema.parse({
	groups: [],
	counters: [
		{
			uid: "focus",
			title: "Focus",
		},
	],
	materials: [
		"artwork:tree",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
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
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
		],
	},
	music: {
		defaultPlaylistUid: "ambient",

		playlists: {
			ambient: {
				title: "Ambient",
				tracks: [],
			},
		},
	},
	items: {
		tree: {
			ui: "detail",
			trigger: "open",
			...timeConditions,
			uid: "tree",
			title: "Tree",
			description: "A living tree.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:tree",
			},
		},
	},
	spaces: [
		{
			uid: "start",
			title: "start",
			width: 3,
			height: 3,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-9",
			title: "room-9",
			width: 3,
			height: 3,
			atmosphereUid: "atmosphere:default",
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
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "start",
	}),
	currentPlaylistUid: "ambient",
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "start",
		})]: "start",
	},
	items: [
		{
			id: "runtime:board:tree",
			itemUid: "tree",
			location: {
				space: readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
				position: {
					x: 1,
					y: 2,
				},
			},
		},
		{
			id: "runtime:second-tree",
			itemUid: "tree",
			location: {
				space: readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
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
					uid: "focus",
					title: "Focus",
				},
			],
			items: {
				tree: {
					...config.items.tree,
					counters: [
						{
							uid: "focus",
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
					focus: {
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
							focus: {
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
		expect(loaded.items.tree?.counters?.[0]?.initial).toBe(-1.12);
		expect(result.runtime.time).toBe(0);
		expect(result.runtime.items.map((item) => item.counters?.focus?.value)).toEqual([
			-1.12,
			0,
		]);
		expect(Object.is(result.runtime.items[1]?.counters?.focus?.value, -0)).toBe(false);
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
				counterUid: "focus",
				reason: "invalid",
			})),
		]);
		expect(result.unnormalized.time).toBe(0.00001);
		expect(input).toEqual(before);
	});

	it("round-trips gameplay state without persisting runtime revisions", () => {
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

		expect(result.fresh.currentPlaylistUid).toBe("ambient");
		expect(result.silent).not.toHaveProperty("currentPlaylistUid");
		expect(result.silentRoundTrip).not.toHaveProperty("currentPlaylistUid");
		expect(result.firstRuntime.entrySeen).toBe(false);
		expect(result.firstRuntime.time).toBe(1079.9625);
		expect(result.resumed.time).toBe(1080);
		expect(result.dehydrated).toEqual({
			...state,
			entrySeen: false,
		});
		expect(result.firstRuntime.items.map((item) => item.revision)).not.toEqual(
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
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "start",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "start",
				})]: "start",
			},
			items: state.items.map((item) => {
				if (item.id !== "runtime:board:tree") {
					return item;
				}

				return {
					...item,
					itemUid: "missing",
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
				itemUid: "missing",
			});
		}
		const missingPlaylist = Effect.runSync(
			fromStateFx({
				state: {
					...state,
					currentPlaylistUid: "missing",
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
							playlistUid: "missing",
						},
					],
				},
			});
		}
	});

	it("rejects saved occupants excluded by loaded geometry without rewriting the save", () => {
		const home = readSpaceInstanceIdFn({
			spaceUid: "start",
		});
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
					id: "masked-board",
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
	const canonicalTree = prepared.itemById.get("tree");
	expect(canonicalTree).not.toBe(config.items.tree);
	const boardTree = runtime.items.find((item) => item.id === "runtime:board:tree");
	const secondTree = runtime.items.find((item) => item.id === "runtime:second-tree");

	expect(boardTree?.item).toBe(canonicalTree);
	expect(secondTree?.item).toBe(canonicalTree);
});

it("round-trips the active Space definition independently of startup and does not invent missing rooms", () => {
	const loadedConfig = GameConfigSchema.parse({
		...config,
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "start",
				title: "Start",
				width: 1,
				height: 1,
				board: [],
			},
			{
				atmosphereUid: "atmosphere:default",
				uid: "active",
				title: "Active",
				width: 4,
				height: 5,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "start",
			initialSpaceUids: [
				"start",
			],
		},
	});
	const saved = {
		...state,
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "start",
			})]: "active",
		},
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
			space: readSpaceInstanceIdFn({
				spaceUid: "start",
			}),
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
			space: readSpaceInstanceIdFn({
				spaceUid: "room-9",
			}),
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
			id: "runtime:duplicate",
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
						itemId: "runtime:duplicate",
					},
				],
			},
		});
	}
	expect(invalid).toEqual(before);
});
