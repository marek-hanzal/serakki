import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";

// Synthetic resolver snapshots are not engine-admission or runtime-validity evidence.
const definitionFn = (uid: string) =>
	ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...constantConditions,
		uid,
		progress: "default",
		title: uid,
		description: uid,
		artwork: {
			scale: 1,
			materialUid: `artwork:${uid}`,
		},
		lines: [],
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
export const inputFn = (ownerItemId: string): LocationSchema.Type => ({
	scope: "input",
	ownerItemId,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line",
	}),
	inputIndex: 0,
});
export const itemFn = (
	id: string,
	location: LocationSchema.Type = boardFn(),
	item = water,
): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: "unchanged",
});
export const jobFn = (id: string, ownerItemId: string) => ({
	id,
	ownerItemId,
	lineUid: "line",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line",
	}),
	durationMs: 100,
	remainingMs: 100,
});
export const runtimeFn = (
	items: RuntimeItemSchema.Type[],
	jobs: RuntimeSchema.Type["jobs"] = [],
): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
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
export const query = {
	distance: "any",
	selector: {
		type: "item",
		itemUid: "water",
	},
} as const;
export const runQueryFn = (
	runtime: RuntimeSchema.Type,
	candidates: "physical" | "board" = "physical",
	distance: DistanceSchema.Type = "any",
	prepared?: ItemQueryCandidatesFx.Service,
	physical?: ItemPhysicalContextFx.Service,
) =>
	Effect.runSync(
		Effect.gen(function* () {
			const population = prepared ?? (yield* createItemQueryCandidatesFx(runtime));
			const reader = physical ?? (yield* createItemPhysicalContextReaderFx(runtime));
			return yield* queryFx({
				origin: boardFn(),
				query: {
					...query,
					distance,
				},
				candidates,
			}).pipe(
				Effect.provideService(ItemQueryCandidatesFx, population),
				Effect.provideService(ItemPhysicalContextFx, reader),
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			);
		}),
	);

// These malformed ancestry snapshots deliberately bypass engine admission.
export const malformedCaseFn = (kind: "missing-owner" | "missing-job" | "cycle") => {
	const child = itemFn("child", inputFn(kind === "missing-owner" ? "absent" : "middle"));
	const middle = itemFn(
		"middle",
		kind === "cycle"
			? inputFn("child")
			: {
					scope: "reserved",
					jobId: "absent-job",
					inputIndex: 0,
				},
		ownerDefinition,
	);
	return {
		child,
		runtime: runtimeFn([
			itemFn("first-valid-hit"),
			child,
			...(kind === "missing-owner"
				? []
				: [
						middle,
					]),
		]),
		error:
			kind === "missing-owner"
				? {
						_tag: "ItemNotFoundError",
						itemId: "absent",
					}
				: {
						message:
							kind === "missing-job"
								? "Item middle job absent-job is missing."
								: "Item child has cyclic ownership.",
					},
	};
};
