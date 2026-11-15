import { Effect } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";

export const QueryTestUids = {
	water: 101,
	owner: 102,
	home: 201,
	away: 202,
	other: 203,
	material: 501,
	artwork: 401,
} as const;
export const QueryRuntimeIds = {
	home: 1,
	away: 2,
	other: 3,
	revision: 999,
} as const;

const definitionFn = (uid: number, title: string) =>
	ItemSchema.parse({
		ui: "detail",
		trigger: "open",
		conditions: [],
		uid,
		title,
		artwork: {
			scale: 1,
			materialUid: QueryTestUids.material,
		},
	});
export const water = definitionFn(QueryTestUids.water, "Water");
export const ownerDefinition = definitionFn(QueryTestUids.owner, "Owner");
export const boardFn = (x = 0): BoardLocationSchema.Type => ({
	space: QueryRuntimeIds.home,
	position: {
		x,
		y: 0,
	},
});

// These snapshots test exact read/alias semantics without engine admission or identity issuance.
export const itemFn = (id: number, location = boardFn(), item = water): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: QueryRuntimeIds.revision,
});
export const runtimeFn = (items: RuntimeItemSchema.Type[]): RuntimeSchema.Type => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: QueryRuntimeIds.home,
	spaces: [
		{
			id: QueryRuntimeIds.home,
			ownerId: 0,
			creatingDef: QueryTestUids.home,
			activeDef: QueryTestUids.home,
		},
	],
	items,
	jobs: [],
});
export const query = {
	distance: "any",
	selector: {
		type: "item",
		itemUid: QueryTestUids.water,
	},
} as const;
export const runQueryFn = (
	runtime: RuntimeSchema.Type,
	distance: DistanceSchema.Type = "any",
	prepared?: ItemQueryCandidatesFx.Service,
) =>
	Effect.runSync(
		Effect.gen(function* () {
			const population = prepared ?? (yield* createItemQueryCandidatesFx(runtime));
			return yield* queryFx({
				origin: boardFn(),
				query: {
					...query,
					distance,
				},
			}).pipe(
				Effect.provideService(ItemQueryCandidatesFx, population),
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			);
		}),
	);
