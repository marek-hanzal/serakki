import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/desktop/_launcher/settings/")({
	beforeLoad: () => {
		throw redirect({
			to: "/desktop/settings/common",
			replace: true,
		});
	},
});
