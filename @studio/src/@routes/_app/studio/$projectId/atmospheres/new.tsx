import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { createAtmosphereDraftFx } from "~studio/atmosphere-authoring/fx/createAtmosphereDraftFx";
import { readStudioProjectFx } from "~studio/authoring-session/fx/readStudioProjectFx";
export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(
				readStudioProjectFx(params.projectId).pipe(
					Effect.flatMap((project) =>
						createAtmosphereDraftFx({
							project,
						}),
					),
				),
				{
					signal: abortController.signal,
				},
			),
		)(),
}).lazy(async () => {
	const { StudioAtmosphereForm } = await import(
		"~studio/atmosphere-authoring/ui/StudioAtmosphereForm"
	);
	return createLazyRoute("/_app/studio/$projectId/atmospheres/new")({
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
