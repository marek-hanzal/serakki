import { createFileRoute } from "@tanstack/react-router";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";

export const Route = createFileRoute("/_app/studio/$projectId/spaces/$spaceUid/form/$sectionId")({
	beforeLoad: ({ params }) => {
		if (SpaceSectionOptions.some(({ value }) => value === params.sectionId)) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
});
