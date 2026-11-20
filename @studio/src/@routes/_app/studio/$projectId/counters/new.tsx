import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/_app/studio/$projectId/counters/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioCounterForm } = await import("~studio/counter-authoring/ui/StudioCounterForm");
	return createLazyRoute("/_app/studio/$projectId/counters/new")({
		component: () => {
			const seed = Route.useLoaderData();
			return seed === undefined ? null : <StudioCounterForm newUid={seed} />;
		},
	});
});
