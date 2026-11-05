import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { GroupMembershipChanges } from "~/item-authoring/type/GroupMembershipChanges";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	| "description"
	| "keywords"
	| "interactions"
	| "lines"
	| "counters"
	| "reactions"
	| "production"
	| "interval"
	| "lifetime"
> & {
	readonly description: string;
	readonly keywords: string;
	readonly lines?: ProductionDraft.Line[];
	readonly production?: {
		readonly maxQueueSize: NonNullable<ItemSchema.Type["production"]>["maxQueueSize"];
		readonly lines: ProductionDraft.Production[];
	};
	readonly interval?: ProductionDraft.Interval;
	readonly lifetime?: ProductionDraft.Lifetime;
	readonly interactions?: ProductionDraft.Interaction[];
	readonly counters: CounterSchema.Type[];
	readonly reactions: ReactionSchema.Type[];
	readonly groupMembershipChanges?: GroupMembershipChanges;
};
