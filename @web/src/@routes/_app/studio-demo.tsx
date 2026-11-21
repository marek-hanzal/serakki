import { createFileRoute, redirect } from "@tanstack/react-router";

/** The landing iframe and the wiki enter the activated demo project through this stable public URL. */
export const Route = createFileRoute("/_app/studio-demo")({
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
