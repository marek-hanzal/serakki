import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/my/studio/")({
	beforeLoad: () => {
		throw redirect({
			to: "/my/studio/home",
			replace: true,
		});
	},
});
