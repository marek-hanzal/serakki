import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { InfluenceDraft } from "~/influence/type/InfluenceDraft";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { MoveSchema } from "~/item-move/schema/MoveSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { GroupMembershipChanges } from "~/item-authoring/type/GroupMembershipChanges";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	| "description"
	| "keywords"
	| "interactions"
	| "lines"
	| "influences"
	| "counters"
	| "reactions"
	| "moves"
> & {
	readonly description: string;
	readonly keywords: string;
	readonly lines?: ProductionDraft.Line[];
	readonly interactions?: ProductionDraft.Interaction[];
	readonly influences: InfluenceDraft[];
	readonly counters: CounterSchema.Type[];
	readonly reactions: ReactionSchema.Type[];
	readonly moves: MoveSchema.Type[];
	readonly groupMembershipChanges?: GroupMembershipChanges;
};
