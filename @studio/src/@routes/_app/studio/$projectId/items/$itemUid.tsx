import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid")({
	params: {
		parse: ({ itemUid }) => ({
			itemUid: IdKeySchema.parse(itemUid),
		}),
		stringify: ({ itemUid }) => ({
			itemUid: String(itemUid),
		}),
	},
});
