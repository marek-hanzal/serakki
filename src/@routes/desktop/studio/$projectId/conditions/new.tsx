import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/conditions/new")({}).lazy(
	async () => {
		const { ConditionForm } = await import("~/condition/ui/ConditionForm");
		return createLazyRoute("/desktop/studio/$projectId/conditions/new")({
			component: ConditionForm,
		});
	},
);
