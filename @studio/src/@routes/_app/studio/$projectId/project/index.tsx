import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/project/")({
	beforeLoad: ({ params }) => {
		throw Route.redirect({
			to: "./detail/$sectionId",
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
});
