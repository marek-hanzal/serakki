import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const sourceConfig = createJobTestConfig();
export const config = prepareGameConfigFn(sourceConfig);

/** Diagnostic reflection resolves immutable labels; it never constructs gameplay state. */
export const definitionIndexFn = (
	entries: readonly (readonly [
		number,
		ItemSchema.Type,
	])[] = [
		[
			2,
			sourceConfig.items[U.forge],
		],
	],
) =>
	new Map(
		entries.map(([id, item]) => [
			id,
			{
				item,
			},
		]),
	);

export const idsFn = (count: number, first = 100) =>
	Array.from(
		{
			length: count,
		},
		(_, index) => first + index,
	);
