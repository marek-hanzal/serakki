import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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

const definitionFn = (uid: string) =>
	ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...timeConditions,
		uid,
		progress: "default",
		title: uid,
		artwork: {
			scale: 1,
			materialUid: `artwork:${uid}`,
		},
	});
export const water = definitionFn("water");
export const ownerDefinition = definitionFn("owner");
export const boardFn = (x = 0): BoardLocationSchema.Type => ({
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
export const itemFn = (id: string, location = boardFn(), item = water): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: "unchanged",
});
export const runtimeFn = (items: RuntimeItemSchema.Type[]): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: boardFn().space,
	spaceUidByInstance: {
		[boardFn().space]: "home",
	},
	items,
	jobs: [],
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
});
export const query = {
	distance: "any",
	selector: {
		type: "item",
		itemUid: "water",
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
