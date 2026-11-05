import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { makeJobSettlementRandomFx } from "./makeJobSettlementRandomFx";
import { discardRuntimeItemTreeFx } from "~/game-runtime/fx/discardRuntimeItemTreeFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";

import { releaseJobReservationsFx } from "./releaseJobReservationsFx";

export namespace abortJobRuntimeFx {
	export interface Props {
		readonly jobId: IdSchema.Type;
		readonly reason: "material-removed" | "player-cancelled" | "owner-removed";
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Result {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Aborts exact Production work without authored reactions; returns surviving reservations. */
export const abortJobRuntimeFx = Effect.fnUntraced(function* ({
	jobId,
	reason,
	runtime,
}: abortJobRuntimeFx.Props) {
	const job = runtime.jobs.find((candidate) => candidate.id === jobId);
	if (job === undefined) return yield* Effect.die(new Error(`Job ${jobId} is missing.`));
	const runtimeOwner = yield* readRuntimeItemByIdFx({
		itemId: job.ownerItemId,
		runtime,
	});
	if (
		!isMatching(
			{
				location: {
					scope: "board",
				},
			},
			runtimeOwner,
		)
	)
		return yield* Effect.die(new Error(`Job ${jobId} owner has no grid origin.`));
	const jobOwner = runtimeOwner;
	const line = readItemLineUseFn({
		item: jobOwner.item,
		executionUid: job.executionUid,
	});
	if (line?.type !== "production")
		return yield* Effect.die(
			new Error(`Job ${jobId} Production ${job.executionUid} is missing.`),
		);
	const space = (yield* readItemPhysicalContextFx({
		item: jobOwner,
		runtime,
	})).origin.space;

	const consumedItems = runtime.items.filter((item) =>
		isMatching(
			{
				location: {
					scope: LocationScopeEnumSchema.enum.Job,
					jobId: job.id,
				},
			},
			item,
		),
	);
	const reservations = runtime.items.filter((item) =>
		isMatching(
			{
				location: {
					scope: LocationScopeEnumSchema.enum.Reserved,
					jobId: job.id,
				},
			},
			item,
		),
	);
	let draft = {
		...runtime,
		jobs: runtime.jobs.filter((candidate) => candidate.id !== job.id),
	} satisfies RuntimeSchema.Type;
	const events: GameEventSchema.Type[] = [
		{
			type: GameEventEnumSchema.enum.JobAborted,
			space,
			jobId: job.id,
			ownerItemId: jobOwner.id,
			itemUid: jobOwner.item.uid,
			executionUid: job.executionUid,
			reason,
		},
	];
	for (const consumedItem of consumedItems) {
		if (!draft.items.some((item) => item.id === consumedItem.id)) continue;
		const discarded = yield* discardRuntimeItemTreeFx({
			ownershipRuntime: runtime,
			item: consumedItem,
			space,
			ownerItemId: jobOwner.id,
			runtime: draft,
		});
		draft = discarded.runtime;
		events.push(...discarded.events);
	}
	const released = yield* makeJobSettlementRandomFx({
		job,
		lineUid: line.lineUid,
		program: releaseJobReservationsFx({
			ownershipRuntime: runtime,
			origin: (yield* readItemPhysicalContextFx({
				item: jobOwner,
				runtime,
			})).origin,
			originItemId: jobOwner.id,
			reservations,
			runtime: draft,
		}),
	});
	return {
		facts: [
			...events,
			...released.events,
		],
		runtime: released.runtime,
	} satisfies abortJobRuntimeFx.Result;
});
