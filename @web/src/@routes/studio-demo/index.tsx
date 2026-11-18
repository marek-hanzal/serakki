import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/")({
	beforeLoad: ({ context }) => {
		throw redirect({
			to: "/studio-demo/studio/$projectId",
			params: {
				projectId: context.demoProjectId,
			},
			replace: true,
		});
	},
});
