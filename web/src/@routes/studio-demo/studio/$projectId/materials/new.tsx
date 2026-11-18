import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/studio-demo/studio/$projectId/materials/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioMaterialForm } = await import("~/material-authoring/ui/StudioMaterialForm");
	return createLazyRoute("/studio-demo/studio/$projectId/materials/new")({
		component: () => {
			const seed = Route.useLoaderData();
			return seed === undefined ? null : <StudioMaterialForm newUid={seed} />;
		},
	});
});
