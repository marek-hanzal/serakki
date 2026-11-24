import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
import { MaterialSectionSearchSchema } from "~studio/material-authoring/schema/MaterialSectionSearchSchema";
export const Route = createFileRoute("/_app/studio/$projectId/materials/new")({
	validateSearch: MaterialSectionSearchSchema,
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioMaterialForm } = await import("~studio/material-authoring/ui/StudioMaterialForm");
	return createLazyRoute("/_app/studio/$projectId/materials/new")({
		component: () => {
			const seed = Route.useLoaderData();
			const { section = "artwork" } = Route.useSearch();
			return seed === undefined ? null : (
				<StudioMaterialForm
					newUid={seed}
					section={section === "delete" ? "artwork" : section}
				/>
			);
		},
	});
});
