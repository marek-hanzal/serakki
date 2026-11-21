import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** The route owns exact Atmosphere identity encoding for all of its detail descendants. */
export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/$atmosphereUid")({
	params: {
		parse: ({ atmosphereUid }) => ({
			atmosphereUid: IdKeySchema.parse(atmosphereUid),
		}),
		stringify: ({ atmosphereUid }) => ({
			atmosphereUid: String(atmosphereUid),
		}),
	},
});
