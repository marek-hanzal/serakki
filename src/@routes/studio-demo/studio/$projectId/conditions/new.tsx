import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/conditions/new")({}).lazy(
	async () => {
		const { ConditionForm } = await import("~/condition/ui/ConditionForm");
		return createLazyRoute("/studio-demo/studio/$projectId/conditions/new")({
			component: ConditionForm,
		});
	},
);
