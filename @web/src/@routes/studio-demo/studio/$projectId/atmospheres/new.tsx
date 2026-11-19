import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioAtmosphereDraftFx } from "~studio/atmosphere-authoring/fx/createStudioAtmosphereDraftFx";
export const Route = createFileRoute("/studio-demo/studio/$projectId/atmospheres/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioAtmosphereDraftFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioAtmosphereForm } = await import(
		"~studio/atmosphere-authoring/ui/StudioAtmosphereForm"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/new")({
		component: () => {
			const seed = Route.useLoaderData();
			return seed === undefined ? null : (
				<StudioAtmosphereForm
					newUid={seed.uid}
					initialLighting={seed.lighting}
				/>
			);
		},
	});
});
