import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemSectionSchema } from "~studio/authoring-mcp/schema/ItemSectionSchema";

/** Exact authored projection; no hydration, evaluation or retained mirror. */
export const readItemSectionFn = (item: ItemSchema.Type, section: ItemSectionSchema.Type) =>
	match(section)
		.with("production.lines", () => item.production?.lines)
		.otherwise((section) => item[section]);
