import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/desktop/studio/$projectId/spaces/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioProjectIdSpacesNewView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdSpacesNewView"
	);
	const Component = StudioProjectIdSpacesNewView.component;
	return createLazyRoute("/desktop/studio/$projectId/spaces/new")({
		component: () => {
			const uid = Route.useLoaderData();
			return uid === undefined ? null : <Component newUid={uid} />;
		},
	});
});
