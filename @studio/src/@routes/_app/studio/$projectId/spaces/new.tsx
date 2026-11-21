import { createClientOnlyFn } from "@tanstack/react-start";
import { readSpaceSectionFn } from "~studio/space-authoring/fn/readSpaceSectionFn";
import { createFileRoute, createLazyRoute, useParams } from "@tanstack/react-router";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
export const Route = createFileRoute("/_app/studio/$projectId/spaces/new")({
	loader: ({ context, params, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)(),
}).lazy(async () => {
	const { SpaceForm } = await import("~studio/space-authoring/ui/SpaceForm");
	const { useStudioProject } = await import("~studio/authoring-session/ui/useStudioProject");
	return createLazyRoute("/_app/studio/$projectId/spaces/new")({
		component: () => {
			const uid = Route.useLoaderData();
			const project = useStudioProject();
			const params = useParams({
				strict: false,
			});
			return uid === undefined ? null : (
				<SpaceForm
					newUid={uid}
					key={project.projectId}
					section={readSpaceSectionFn(params.sectionId)}
				/>
			);
		},
	});
});
