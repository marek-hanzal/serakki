import { match } from "ts-pattern";
import type { PackTranslationTargetSchema } from "~/pack-translation/schema/PackTranslationTargetSchema";

/** Admission/exchange identity only; rendering uses nested maps without serialized lookup keys. */
export const readPackTranslationSlotKeyFn = (
	target: PackTranslationTargetSchema.Type,
	value: string,
): string =>
	match(target)
		.with(
			{
				type: "game",
			},
			({ field }) =>
				JSON.stringify([
					"game",
					field,
				]),
		)
		.with(
			{
				type: "item",
			},
			({ itemUid, field }) =>
				JSON.stringify([
					"item",
					itemUid,
					field,
				]),
		)
		.with(
			{
				type: "line",
			},
			({ lineUid, field }) =>
				JSON.stringify([
					"line",
					lineUid,
					field,
					"",
				]),
		)
		.with(
			{
				type: "counter",
			},
			({ ownerItemUid, counterUid }) =>
				JSON.stringify([
					"counter",
					ownerItemUid,
					counterUid,
					"title",
				]),
		)
		.with(
			{
				type: "condition",
			},
			({ ownerItemUid, conditionUid }) =>
				JSON.stringify([
					"condition",
					ownerItemUid,
					conditionUid,
					"hint",
					value,
				]),
		)
		.exhaustive();
