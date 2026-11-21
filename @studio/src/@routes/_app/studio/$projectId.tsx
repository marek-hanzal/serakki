import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { Effect, Result } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { StudioBoardLaunchSearchSchema } from "~studio/studio-board/schema/StudioBoardLaunchSearchSchema";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { syncStudioBoardGameFx } from "~studio/studio-board/fx/syncStudioBoardGameFx";

const syncRoutedStudioBoardGameFx = Effect.fn("syncRoutedStudioBoardGameFx")(function* (
	project: ProjectPayloadSchema.Type | undefined,
	launch?: StudioBoardLaunchSearchSchema.Type,
) {
	if (project === undefined) return yield* releaseCurrentStudioBoardGameFx;
	// Cached route data may precede a hard Refresh to a lower revision.
	const current = yield* Atom.get(StudioProjectAtom(project.projectId));
	yield* syncStudioBoardGameFx(current ?? project, launch);
});

export const Route = createFileRoute("/_app/studio/$projectId")({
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
				context.rendererRuntime.runPromise(readStudioProjectSourceFx(params.projectId), {
					signal: abortController.signal,
				}),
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
					console.error("Serakki Studio Board game could not be synchronized.", cause),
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
					console.error("Serakki Studio Board game could not be synchronized.", cause),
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
}).lazy(async () => {
	const { StudioProjectIdView } = await import("~studio/studio-entry/ui/StudioProjectIdView");
	return createLazyRoute("/_app/studio/$projectId")(StudioProjectIdView);
});
