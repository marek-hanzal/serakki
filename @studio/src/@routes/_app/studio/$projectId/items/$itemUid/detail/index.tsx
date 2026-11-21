import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail/")({
	beforeLoad: ({ params }) => {
		throw Route.redirect({
			to: "./$sectionId",
			params: {
				...params,
				sectionId: "identity",
			},
			replace: true,
		});
	},
});
