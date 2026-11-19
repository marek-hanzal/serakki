import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/studio-demo/studio/$projectId/groups/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioGroupForm } = await import("~studio/group-authoring/ui/StudioGroupForm");
	return createLazyRoute("/studio-demo/studio/$projectId/groups/new")({
		component: () => {
			const seed = Route.useLoaderData();
			return seed === undefined ? null : <StudioGroupForm newUid={seed} />;
		},
	});
});
