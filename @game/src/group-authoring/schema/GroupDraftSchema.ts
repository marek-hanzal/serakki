import { z } from "zod";
import { GroupSchema } from "~/group/schema/GroupSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Membership is a draft projection; saved membership belongs to each Item. */
export const GroupDraftSchema = GroupSchema.extend({
	memberUids: z
		.array(IdSchema)
		.refine((uids) => new Set(uids).size === uids.length, "Choose each Item only once."),
});
export type GroupDraftSchema = typeof GroupDraftSchema;
export namespace GroupDraftSchema {
	export type Type = z.infer<GroupDraftSchema>;
}
