import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { InfluenceDraft } from "~/influence/type/InfluenceDraft";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	"description" | "keywords" | "merge" | "lines" | "influences"
> & {
	readonly description: string;
	readonly keywords: string;
	readonly lines?: ProductionDraft.Line[];
	readonly merge?: ProductionDraft.Merge[];
	readonly influences: InfluenceDraft[];
};
