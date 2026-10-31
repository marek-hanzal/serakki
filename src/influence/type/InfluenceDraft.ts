import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";

/** A new Influence may await its chosen change until the surrounding Item is saved. */
export type InfluenceDraft = Omit<InfluenceSchema.Type, "modifier"> & {
	readonly modifier?: InfluenceSchema.Type["modifier"];
};
