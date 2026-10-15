import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/")({
	beforeLoad: ({ context }) => {
		throw redirect({
			to: "/editor-demo/studio/$projectId/editor/items/list",
			params: {
				projectId: context.demoProjectId,
			},
			replace: true,
		});
	},
});
