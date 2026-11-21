import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** The route owns exact Material identity encoding for all of its detail descendants. */
export const Route = createFileRoute("/_app/studio/$projectId/materials/$materialUid")({
	params: {
		parse: ({ materialUid }) => ({
			materialUid: IdKeySchema.parse(materialUid),
		}),
		stringify: ({ materialUid }) => ({
			materialUid: String(materialUid),
		}),
	},
});
