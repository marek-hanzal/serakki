import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, createLazyRoute, redirect } from "@tanstack/react-router";
import { Effect, Result } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { encodeRouteIdFn } from "~/routing/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/routing/fn/decodeRouteIdFn";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectRenameAtom } from "~studio/authoring-session/atom/StudioProjectRenameAtom";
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
	// A destination still naming a changed Project ID, such as a leave prompt's continuation, moves to the new ID.
	beforeLoad: ({ buildLocation, location, params, preload }) => {
		if (preload) return;
		const renames = RendererAtomRegistry.get(StudioProjectRenameAtom);
		const renamed = renames.get(params.projectId);
		if (renamed === undefined) {
			// Arriving at a Project that was not renamed leaves every renamed route behind.
			if (renames.size > 0) RendererAtomRegistry.set(StudioProjectRenameAtom, new Map());
			return;
		}
		// Both roots carry the router's own path encoding, like `location.href`.
		const readRootFn = (projectId: string) =>
			buildLocation({
				to: "/studio/$projectId",
				params: {
					projectId,
				},
			}).href;
		const root = readRootFn(params.projectId);
		if (!location.href.startsWith(root)) return;
		throw redirect({
			href: `${readRootFn(renamed)}${location.href.slice(root.length)}`,
			replace: true,
		});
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
		// Leaving every Project route also leaves any renamed one behind.
		if (RendererAtomRegistry.get(StudioProjectRenameAtom).size > 0)
			RendererAtomRegistry.set(StudioProjectRenameAtom, new Map());
		return createClientOnlyFn(() => {
			void context.rendererRuntime
				.runPromise(releaseCurrentStudioBoardGameFx)
				.catch((cause) =>
					console.error("Serakki Studio Board game could not be released.", cause),
				);
		})();
	},
}).lazy(async () => {
	const { StudioProjectRoute } = await import("~studio/authoring-shell/ui/StudioProjectRoute");
	return createLazyRoute("/_app/studio/$projectId")(StudioProjectRoute);
});
