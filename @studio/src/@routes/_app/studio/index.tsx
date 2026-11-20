import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/")({
	beforeLoad: () => {
		throw redirect({
			to: "/projects",
			replace: true,
		});
	},
});
