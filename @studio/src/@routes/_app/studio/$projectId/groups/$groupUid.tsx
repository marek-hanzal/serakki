import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** The route owns exact Group identity encoding for all of its detail descendants. */
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid")({
	params: {
		parse: ({ groupUid }) => ({
			groupUid: IdKeySchema.parse(groupUid),
		}),
		stringify: ({ groupUid }) => ({
			groupUid: String(groupUid),
		}),
	},
});
