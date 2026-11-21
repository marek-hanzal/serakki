import { createFileRoute, redirect } from "@tanstack/react-router";

/** The website has one temporary project and no project catalog. */
export const Route = createFileRoute("/_app/studio/")({
	beforeLoad: ({ context }) => {
		throw redirect({
			to: "/studio/$projectId",
			params: {
				projectId: context.demoProjectId,
			},
			replace: true,
		});
	},
});
