import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/my/dashboard/")({
	beforeLoad: () => {
		throw redirect({
			to: "/my/profile",
			replace: true,
		});
	},
});
