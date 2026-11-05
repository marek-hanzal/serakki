import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Outcomes may be incomplete while the owning Space draft is being edited. */
export type SpaceDraft = Omit<SpaceSchema.Type, "reactions" | "interval" | "lifetime"> & {
	readonly interval?: ProductionDraft.Interval;
	readonly lifetime?: ProductionDraft.Lifetime;
	readonly reactions?: ProductionDraft.Reaction[];
};
