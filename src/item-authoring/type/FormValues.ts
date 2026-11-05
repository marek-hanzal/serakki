import type { ConditionDraft } from "~/condition/type/ConditionDraft";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { GroupMembershipChanges } from "~/item-authoring/type/GroupMembershipChanges";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	| "conditions"
	| "description"
	| "keywords"
	| "interactions"
	| "counters"
	| "reactions"
	| "production"
	| "interval"
	| "lifetime"
> & {
	readonly conditions: ConditionDraft[];
	readonly description: string;
	readonly keywords: string;
	readonly production?: Omit<NonNullable<ItemSchema.Type["production"]>, "lines"> & {
		readonly lines: ProductionDraft.Production[];
	};
	readonly interval?: ProductionDraft.Interval;
	readonly lifetime?: ProductionDraft.Lifetime;
	readonly interactions?: ProductionDraft.Interaction[];
	readonly counters: CounterSchema.Type[];
	readonly reactions: ProductionDraft.Reaction[];
	readonly groupMembershipChanges?: GroupMembershipChanges;
};
