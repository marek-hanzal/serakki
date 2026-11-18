import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/desktop/studio/")({
	beforeLoad: () => {
		throw redirect({
			to: "/desktop/games",
			replace: true,
		});
	},
});
