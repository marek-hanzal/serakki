import { createClientOnlyFn } from "@tanstack/react-start";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { syncEditorBoardGameFx } from "~/editor-board/fx/syncEditorBoardGameFx";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import type { RootContext } from "~/application-shell/context/RootContext";

export const createStudioProjectRoute = (
	routeId:
		| "/desktop/studio/$projectId"
		| "/my/studio/$projectId"
		| "/editor-demo/studio/$projectId",
	prepareFx?: (context: RootContext) => Effect.Effect<void, unknown>,
) => {
	const syncRoutedEditorBoardGameFx = Effect.fn("syncRoutedEditorBoardGameFx")(function* (
		project: ProjectPayloadSchema.Type | undefined,
	) {
		if (project === undefined) return yield* releaseCurrentEditorBoardGameFx;
		// Cached route data may precede a hard Refresh to a lower revision.
		const current = yield* Atom.get(EditorProjectAtom(project.projectId));
		yield* syncEditorBoardGameFx(current ?? project);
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
						readEditorProjectSourceFx(params.projectId),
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
						syncRoutedEditorBoardGameFx(status === "success" ? loaderData : undefined),
					)
					.catch((cause) =>
						console.error(
							"Serakki editor Board game could not be synchronized.",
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
						syncRoutedEditorBoardGameFx(status === "success" ? loaderData : undefined),
					)
					.catch((cause) =>
						console.error(
							"Serakki editor Board game could not be synchronized.",
							cause,
						),
					);
			})();
		},
		onLeave: ({ context }) => {
			if (typeof window === "undefined") return;
			return createClientOnlyFn(() => {
				void context.rendererRuntime
					.runPromise(releaseCurrentEditorBoardGameFx)
					.catch((cause) =>
						console.error("Serakki editor Board game could not be released.", cause),
					);
			})();
		},
	});
};
