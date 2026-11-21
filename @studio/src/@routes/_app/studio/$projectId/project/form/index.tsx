import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/project/form/")({
	beforeLoad: ({ params, search }) => {
		throw Route.redirect({
			to: "./$sectionId",
			params: {
				...params,
				sectionId: "general",
			},
			search,
			replace: true,
		});
	},
});
