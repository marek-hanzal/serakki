import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { StudioBoardLaunchSearchSchema } from "~studio/studio-board/schema/StudioBoardLaunchSearchSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Result } from "effect";
import { encodeRouteIdFn } from "~studio/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~studio/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { syncStudioBoardGameFx } from "~studio/studio-board/fx/syncStudioBoardGameFx";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";

export const createStudioProjectRoute = (
	routeId: StudioFileRouteId<"/desktop/studio/$projectId" | "/studio-demo/studio/$projectId">,
) => {
	const syncRoutedStudioBoardGameFx = Effect.fn("syncRoutedStudioBoardGameFx")(function* (
		project: ProjectPayloadSchema.Type | undefined,
		launch?: StudioBoardLaunchSearchSchema.Type,
	) {
		if (project === undefined) return yield* releaseCurrentStudioBoardGameFx;
		// Cached route data may precede a hard Refresh to a lower revision.
		const current = yield* Atom.get(StudioProjectAtom(project.projectId));
		yield* syncStudioBoardGameFx(current ?? project, launch);
	});
	return createFileRoute(routeId)({
		validateSearch: StudioBoardLaunchSearchSchema,
		params: {
			parse: ({ projectId }) => ({
				projectId: Result.getOrThrowWith(
					decodeRouteIdFn(projectId),
					(message) => new Error(message),
				),
			}),
			stringify: ({ projectId }) => ({
				projectId: encodeRouteIdFn(projectId),
			}),
		},
		loader: {
			handler: ({ abortController, context, params }) =>
				createClientOnlyFn(() =>
					context.rendererRuntime.runPromise(
						readStudioProjectSourceFx(params.projectId),
						{
							signal: abortController.signal,
						},
					),
				)(),
			staleReloadMode: "blocking",
		},
		onEnter: ({ context, loaderData, status, search }) => {
			// Router lifecycle also runs during SSR; stop before invoking the throwing client-only stub.
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(
						syncRoutedStudioBoardGameFx(
							status === "success" ? loaderData : undefined,
							search,
						),
					)
					.catch((cause) =>
						console.error(
							"Serakki Studio Board game could not be synchronized.",
							cause,
						),
					);
			})();
		},
		onStay: ({ context, loaderData, status, search }) => {
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(
						syncRoutedStudioBoardGameFx(
							status === "success" ? loaderData : undefined,
							search,
						),
					)
					.catch((cause) =>
						console.error(
							"Serakki Studio Board game could not be synchronized.",
							cause,
						),
					);
			})();
		},
		onLeave: ({ context }) => {
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(releaseCurrentStudioBoardGameFx)
					.catch((cause) =>
						console.error("Serakki Studio Board game could not be released.", cause),
					);
			})();
		},
	});
};
