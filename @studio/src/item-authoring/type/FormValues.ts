import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ConditionDraft } from "~studio/condition/type/ConditionDraft";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	| "conditions"
	| "description"
	| "keywords"
	| "interactions"
	| "counters"
	| "production"
	| "interval"
> & {
	readonly conditions: ConditionDraft[];
	readonly description: string;
	readonly keywords: string;
	readonly production?: Omit<NonNullable<ItemSchema.Type["production"]>, "lines"> & {
		readonly lines: ProductionDraft.Production[];
	};
	readonly interval?: ProductionDraft.Interval[];
	readonly interactions?: ProductionDraft.Interaction[];
	readonly counters: InitialCounterSchema.Type[];
};
