import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	"artwork" | "description" | "keywords" | "merge" | "lines" | "maxQueueSize" | "lifetime"
> & {
	readonly artwork: {
		readonly scale: number;
		readonly effect?: ItemSchema.Type["artwork"]["effect"];
		readonly default: [
			string,
			string,
		];
	};
	readonly description: string;
	readonly keywords: string;
	readonly lines?: ProductionDraft.Line[];
	readonly maxQueueSize?: number;
	readonly merge?: ProductionDraft.Merge[];
	readonly lifetime?: Omit<NonNullable<ItemSchema.Type["lifetime"]>, "rules"> & {
		readonly rules: ProductionDraft.Rule<"enable" | "disable">[];
	};
};
