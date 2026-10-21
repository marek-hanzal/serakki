import { createClientOnlyFn } from "@tanstack/react-start";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { releaseCurrentStudioBoardGameFx } from "~/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { syncStudioBoardGameFx } from "~/studio-board/fx/syncStudioBoardGameFx";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import type { RootContext } from "~/application-shell/context/RootContext";

export const createStudioProjectRoute = (
	routeId:
		| "/desktop/studio/$projectId"
		| "/my/studio/$projectId"
		| "/studio-demo/studio/$projectId",
	prepareFx?: (context: RootContext) => Effect.Effect<void, unknown>,
) => {
	const syncRoutedStudioBoardGameFx = Effect.fn("syncRoutedStudioBoardGameFx")(function* (
		project: ProjectPayloadSchema.Type | undefined,
	) {
		if (project === undefined) return yield* releaseCurrentStudioBoardGameFx;
		// Cached route data may precede a hard Refresh to a lower revision.
		const current = yield* Atom.get(StudioProjectAtom(project.projectId));
		yield* syncStudioBoardGameFx(current ?? project);
	});
	return createFileRoute(routeId)({
		beforeLoad: ({ context, abortController }) =>
			prepareFx === undefined
				? undefined
				: Effect.runPromise(prepareFx(context), {
						signal: abortController.signal,
					}),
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
		onEnter: ({ context, loaderData, status }) => {
			// Router lifecycle also runs during SSR; stop before invoking the throwing client-only stub.
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(
						syncRoutedStudioBoardGameFx(status === "success" ? loaderData : undefined),
					)
					.catch((cause) =>
						console.error(
							"Serakki Studio Board game could not be synchronized.",
							cause,
						),
					);
			})();
		},
		onStay: ({ context, loaderData, status }) => {
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(
						syncRoutedStudioBoardGameFx(status === "success" ? loaderData : undefined),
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
