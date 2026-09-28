import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/")({
	beforeLoad: ({ params, search }) => {
		throw redirect({
			to: "/editor/$projectId/images/$resourceUid/detail/overview",
			params,
			search,
			replace: true,
		});
	},
});
