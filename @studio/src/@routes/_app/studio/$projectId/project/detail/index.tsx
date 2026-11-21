import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/project/detail/")({
	beforeLoad: ({ params }) => {
		throw Route.redirect({
			to: "./$sectionId",
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
});
