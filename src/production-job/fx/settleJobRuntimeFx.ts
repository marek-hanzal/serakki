import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ReservedRuntimeItemSchema } from "~/game-runtime/schema/ReservedRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { releaseJobReservationsFx } from "./releaseJobReservationsFx";

export namespace settleJobRuntimeFx {
	export interface Props {
		readonly job: JobSchema.Type;
		/** Completion input retains the detached Job's material ancestry. */
		readonly ownershipRuntime: RuntimeSchema.Type;
		readonly owner: RuntimeItemSchema.Type;
		readonly lineOutcome?: OutcomeTableSchema.Type;
		readonly reservations: readonly ReservedRuntimeItemSchema.Type[];
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Applies completed output, then returns still-owned reservations exactly once. */
export const settleJobRuntimeFx = Effect.fn("settleJobRuntimeFx")(function* (
	context: settleJobRuntimeFx.Props,
) {
	const { origin } = yield* readItemPhysicalContextFx({
		item: context.owner,
		runtime: context.ownershipRuntime,
	});
	const outcome =
		context.lineOutcome === undefined
			? {
					roll: [],
				}
			: yield* resolveOutcomeTableFx({
					definitions: context.owner.item,
					ownerItemId: context.owner.id,
					lineUid: context.job.lineUid,
					origin,
					contextRuntime: context.ownershipRuntime,
					outcome: context.lineOutcome,
				});
	const applied = yield* applyOutcomeTableFx({
		outcome,
		runtime: context.runtime,
		ownershipRuntime: context.ownershipRuntime,
	});
	if (applied.type === "block") return yield* Effect.fail(applied.error);
	const released = yield* releaseJobReservationsFx({
		ownershipRuntime: context.ownershipRuntime,
		origin,
		originItemId: context.owner.id,
		reservations: context.reservations,
		runtime: applied.runtime,
	});
	return {
		runtime: released.runtime,
		facts: [
			...(applied.effects.length === 0
				? []
				: [
						{
							type: "outcome:applied" as const,
							originItemId: context.owner.id,
							effects: applied.effects,
						},
					]),
			...released.events,
		],
	} satisfies settleJobRuntimeFx.Result;
});
