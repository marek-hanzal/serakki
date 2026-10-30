import { Effect } from "effect";
import { match } from "ts-pattern";

import { TypeSchema } from "~/production-condition/schema/TypeSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readItemInStackFn } from "~/item-location/fn/readItemInStackFn";

export namespace whenFx {
	export interface Props {
		origin: BoardLocationSchema.Type;
		when: WhenSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}
}

/**
 * Evaluates one condition against the caller's pinned runtime snapshot.
 */
export const whenFx = Effect.fn("whenFx")(function* ({
	origin,
	when,
	subjectItemId,
}: whenFx.Props) {
	if (when.type === "in-stack") {
		if (subjectItemId === undefined) return false;
		return readItemInStackFn({
			itemId: subjectItemId,
			runtime: yield* readRuntimeFx(),
		});
	}
	const items = yield* queryFx({
		candidates: "physical",
		origin,
		query: when.query,
	});
	const quantity = items.length;

	return match(when)
		.with(
			{
				type: TypeSchema.enum.Exists,
			},
			() => {
				return quantity > 0;
			},
		)
		.with(
			{
				type: TypeSchema.enum.Count,
			},
			({ count }) => {
				return quantity === count;
			},
		)
		.with(
			{
				type: TypeSchema.enum.Range,
			},
			({ max, min }) => {
				return (
					(min === undefined || quantity >= min) && (max === undefined || quantity <= max)
				);
			},
		)
		.exhaustive();
});
