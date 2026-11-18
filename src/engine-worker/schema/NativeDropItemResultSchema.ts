import { z } from "zod";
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

/** Only a rejected native drop carries a numeric reason. Game and Studio share the named result. */
export const NativeDropItemResultSchema = z.discriminatedUnion("kind", [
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
]) satisfies z.ZodType<DropItemResult>;

export type NativeDropItemResultSchema = typeof NativeDropItemResultSchema;
export namespace NativeDropItemResultSchema {
	export type Type = z.infer<NativeDropItemResultSchema>;
}
