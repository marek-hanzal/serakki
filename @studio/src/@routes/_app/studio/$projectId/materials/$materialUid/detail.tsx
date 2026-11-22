import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { MaterialSectionSearchSchema } from "~studio/material-authoring/schema/MaterialSectionSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/materials/$materialUid/detail")({
	validateSearch: MaterialSectionSearchSchema,
}).lazy(async () => {
	const { StudioMaterialRoute } = await import(
		"~studio/material-authoring/ui/StudioMaterialRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/materials/$materialUid/detail")({
		component: () => <StudioMaterialRoute mode="detail" />,
	});
});
