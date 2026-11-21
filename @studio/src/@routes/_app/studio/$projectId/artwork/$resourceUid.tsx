import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid")({
	params: {
		parse: ({ resourceUid }) => ({
			resourceUid: IdKeySchema.parse(resourceUid),
		}),
		stringify: ({ resourceUid }) => ({
			resourceUid: String(resourceUid),
		}),
	},
});
