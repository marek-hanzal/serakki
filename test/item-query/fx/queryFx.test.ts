import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const config = GameConfigSchema.parse({
	materials: [
		"artwork:tree",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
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
		id: "game:query-test",
		title: "Query test",
		board: {
			width: 10,
			height: 10,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		tree: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "tree",
			progress: "default",
			title: "Tree",
			description: "A living tree.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:tree",
			},
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-9",
			title: "room-9",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-2",
			title: "room-2",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const item = (id: string, location: LocationSchema.Type): RuntimeItemSchema.Type => ({
	id,
	item: config.items.tree,
	location,
	revision: `revision:${id}`,
});

const board = (id: string, space: string, x: number, y = 0) =>
	item(id, {
		scope: "board",
		space,
		position: {
			x,
			y,
		},
	});

const runtime = ({
	currentSpace = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	items,
	jobs = [],
}: {
	readonly currentSpace?: string;
	readonly items: RuntimeSchema.Type["items"];
	readonly jobs?: RuntimeSchema.Type["jobs"];
}): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace,
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items,
	jobs,
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
});

const origin = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;

const selector = {
	itemUid: "tree",
	type: "item",
} as const;

const runQuery = ({
	query,
	runtime,
	queryOrigin = origin,
	candidates = "physical",
}: {
	readonly query: QuerySchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly queryOrigin?: BoardLocationSchema.Type;
	readonly candidates?: "physical" | "board";
}) =>
	queryFx({
		candidates,
		origin: queryOrigin,
		query,
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);

const readIds = (items: ReadonlyArray<RuntimeItemSchema.Type>) => items.map(({ id }) => id);

describe("queryFx", () => {
	it("combines Close and Near without Self or other Spaces and preserves exact rings and Far", () => {
		const snapshot = runtime({
			items: [
				board(
					"origin",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					0,
				),
				board(
					"close",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					1,
				),
				board(
					"close-diagonal",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					1,
					1,
				),
				board(
					"near",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					2,
				),
				board(
					"near-diagonal",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					2,
					2,
				),
				board(
					"far",
					readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					3,
				),
				board(
					"other-space",
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					1,
				),
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const query = (distance: DistanceSchema.Type) =>
					runQuery({
						query: {
							distance,
							selector,
						},
						runtime: snapshot,
					});
				return {
					any: yield* query("any"),
					self: yield* query("self"),
					close: yield* query("close"),
					nearClose: yield* query("near-close"),
					near: yield* query("near"),
					far: yield* query("far"),
				};
			}),
		);

		expect(readIds(result.self)).toEqual([
			"origin",
		]);
		expect(readIds(result.any)).toEqual([
			"origin",
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
			"far",
		]);
		expect(readIds(result.close)).toEqual([
			"close",
			"close-diagonal",
		]);
		expect(readIds(result.nearClose)).toEqual([
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
		]);
		expect(readIds(result.near)).toEqual([
			"near",
			"near-diagonal",
		]);
		expect(readIds(result.far)).toEqual([
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
			"far",
		]);
	});
});

it("resolves held identities through physical ownership without making them Board candidates", () => {
	const snapshot = runtime({
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-9",
		}),
		items: [
			board(
				"self",
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				0,
			),
			board(
				"local",
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				1,
			),
			board(
				"remote",
				readSpaceInstanceIdFn({
					spaceUid: "room-2",
				}),
				0,
			),
			item("buffer", {
				scope: "input",
				ownerItemId: "self",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				inputIndex: 0,
			}),
			item("reserved", {
				scope: "reserved",
				jobId: "job",
				inputIndex: 0,
			}),
			item("consumed", {
				scope: "job",
				jobId: "job",
				inputIndex: 0,
			}),
			item("nested", {
				scope: "input",
				ownerItemId: "reserved",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "nested-line",
				}),
				inputIndex: 0,
			}),
			item("remote-buffer", {
				scope: "input",
				ownerItemId: "remote",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				inputIndex: 0,
			}),
		],
		jobs: [
			{
				id: "job",
				ownerItemId: "local",
				lineUid: "line",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				durationMs: 1000,
				remainingMs: 1000,
			},
		],
	});
	const selected = Effect.runSync(
		Effect.gen(function* () {
			const query = (
				distance: DistanceSchema.Type,
				candidates: "physical" | "board" = "physical",
			) =>
				runQuery({
					query: {
						distance,
						selector,
					},
					runtime: snapshot,
					candidates,
				});
			return {
				any: readIds(yield* query("any")),
				self: readIds(yield* query("self")),
				far: readIds(yield* query("far")),
				board: readIds(yield* query("any", "board")),
			};
		}),
	);
	expect(selected).toEqual({
		any: [
			"self",
			"local",
			"buffer",
			"reserved",
			"consumed",
			"nested",
		],
		self: [
			"self",
			"buffer",
		],
		far: [
			"local",
			"reserved",
			"consumed",
			"nested",
		],
		board: [
			"self",
			"local",
		],
	});
});
