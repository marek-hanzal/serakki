import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_launcher/settings/")({
	beforeLoad: () => {
		throw redirect({
			to: "/settings/general",
			replace: true,
		});
	},
});
