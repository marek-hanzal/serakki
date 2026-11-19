import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/studio-demo/studio/$projectId/playlists/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { StudioPlaylistForm } = await import("~studio/music-authoring/ui/StudioPlaylistForm");
	return createLazyRoute("/studio-demo/studio/$projectId/playlists/new")({
		component: () => {
			const seed = Route.useLoaderData();
			return seed === undefined ? null : <StudioPlaylistForm newUid={seed} />;
		},
	});
});
