import { z } from "zod";
import { isMatching, P } from "ts-pattern";
import { readNativeDropKindFn } from "~/engine-worker/fn/readNativeDropKindFn";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";

const reasonByCode: Readonly<Partial<Record<number, DropItemRejectedReason>>> = {
	1: DropItemRejectedReason.Occupied,
	2: DropItemRejectedReason.Blocked,
	3: DropItemRejectedReason.StaleSource,
	4: DropItemRejectedReason.StaleTarget,
	5: DropItemRejectedReason.InvalidTarget,
};
const [move, swap, interaction, ignored, rejected] = DropItemResultSchema.options;

const namedResult = z.discriminatedUnion("kind", [
	move,
	swap,
	interaction,
	ignored,
	rejected.extend({
		reason: z.preprocess(
			(code) => (typeof code === "number" ? reasonByCode[code] : undefined),
			rejected.shape.reason,
		),
	}),
]);

const hasNumericKindFn = isMatching({
	kind: P.number,
});

/** Bind the wire discriminant before selecting the public result shape. */
export const NativeDropItemResultSchema = z.preprocess(
	(value) =>
		hasNumericKindFn(value)
			? {
					...value,
					kind: readNativeDropKindFn(value.kind),
				}
			: undefined,
	namedResult,
) satisfies z.ZodType<DropItemResult>;

export type NativeDropItemResultSchema = typeof NativeDropItemResultSchema;
export namespace NativeDropItemResultSchema {
	export type Type = z.infer<NativeDropItemResultSchema>;
}
