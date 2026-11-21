import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

export const Route = createFileRoute("/_app/studio/$projectId/spaces/$spaceUid/form")({
	params: {
		parse: ({ spaceUid }) => ({
			spaceUid: IdKeySchema.parse(spaceUid),
		}),
		stringify: ({ spaceUid }) => ({
			spaceUid: String(spaceUid),
		}),
	},
}).lazy(async () => {
	const { StudioProjectIdSpacesSpaceUidFormView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdSpacesSpaceUidFormView"
	);
	return createLazyRoute("/_app/studio/$projectId/spaces/$spaceUid/form")({
		component: StudioProjectIdSpacesSpaceUidFormView,
	});
});
