import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemSectionSchema } from "~/authoring-mcp/schema/ItemSectionSchema";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";

/** Exact authored projection; no hydration, evaluation or retained mirror. */
export const readItemSectionFn = (item: ItemSchema.Type, section: ItemSectionSchema.Type) =>
	match(section)
		.with("production.lines", () => item.production?.lines)
		.with("interval.lines", () => readTimerLinesFn(item, "interval"))
		.with("lifetime.lines", () => readTimerLinesFn(item, "lifetime"))
		.otherwise((section) => item[section]);
