import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/")({
	beforeLoad: ({ params, search }) => {
		throw Route.redirect({
			to: "./overview",
			params,
			search,
			replace: true,
		});
	},
});
