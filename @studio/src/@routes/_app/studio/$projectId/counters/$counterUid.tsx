import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** The route owns exact Counter identity encoding for all of its detail descendants. */
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid")({
	params: {
		parse: ({ counterUid }) => ({
			counterUid: IdKeySchema.parse(counterUid),
		}),
		stringify: ({ counterUid }) => ({
			counterUid: String(counterUid),
		}),
	},
});
