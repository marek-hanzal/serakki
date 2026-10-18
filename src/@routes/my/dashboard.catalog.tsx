import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/my/dashboard/catalog")({
	beforeLoad: () => {
		throw redirect({
			to: "/my/serapacks",
			search: (search) => search,
			replace: true,
		});
	},
});
