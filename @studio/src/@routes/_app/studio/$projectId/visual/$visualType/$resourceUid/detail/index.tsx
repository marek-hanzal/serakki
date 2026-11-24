import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
	"/_app/studio/$projectId/visual/$visualType/$resourceUid/detail/",
)({
	beforeLoad: ({ params, search }) => {
		throw Route.redirect({
			to: "./$sectionId",
			params: {
				...params,
				sectionId: "overview",
			},
			search,
			replace: true,
		});
	},
});
