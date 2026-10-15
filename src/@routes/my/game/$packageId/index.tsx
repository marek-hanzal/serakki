import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/my/game/$packageId/")({
	beforeLoad: ({ params, search }) => {
		throw redirect({
			to: "/my/game/$packageId/board",
			params,
			search,
			replace: true,
		});
	},
});
