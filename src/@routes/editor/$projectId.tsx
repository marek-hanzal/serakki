import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { EditorGraphProvider } from "~/graph/ui/EditorGraphProvider";
import { Tx } from "~/translation/ui/Tx";
import { createFileRoute, getRouteApi, Outlet } from "@tanstack/react-router";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";

import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { syncEditorBoardGameFx } from "~/editor-board/fx/syncEditorBoardGameFx";
import type { Project } from "~/project-authoring/type/Project";
import { EditorProjectProvider } from "~/authoring-session/ui/useEditorProject";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";
import { Button } from "~/ui/ui/Button";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { useEditorHostNavigation } from "~/authoring-shell/ui/EditorHostNavigation";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ResourceUrlSession";

const syncRoutedEditorBoardGameFx = Effect.fn("syncRoutedEditorBoardGameFx")(function* (
	project: Project | undefined,
) {
	if (project === undefined) return yield* releaseCurrentEditorBoardGameFx;
	// Cached route data may precede a hard Refresh to a lower revision.
	const current = yield* Atom.get(EditorProjectAtom(project.projectId));
	yield* syncEditorBoardGameFx(current ?? project);
});

/** Loads the canonical project before any editor tool mounts. */
export const Route = createFileRoute("/editor/$projectId")({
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
			context.rendererRuntime.runPromise(
				readProjectFx({
					projectId: params.projectId,
				}).pipe(
					Effect.tap((project) =>
						Atom.set(EditorProjectAtom(project.projectId), {
							project,
						}),
					),
				),
				{
					signal: abortController.signal,
				},
			),
		staleReloadMode: "blocking",
	},
	onEnter: ({ context, loaderData }) => {
		void context.rendererRuntime
			.runPromise(syncRoutedEditorBoardGameFx(loaderData))
			.catch((cause) =>
				console.error("Serakki editor Board game could not be synchronized.", cause),
			);
	},
	onStay: ({ context, loaderData }) => {
		void context.rendererRuntime
			.runPromise(syncRoutedEditorBoardGameFx(loaderData))
			.catch((cause) =>
				console.error("Serakki editor Board game could not be synchronized.", cause),
			);
	},
	onLeave: ({ context }) => {
		void context.rendererRuntime
			.runPromise(releaseCurrentEditorBoardGameFx)
			.catch((cause) =>
				console.error("Serakki editor Board game could not be released.", cause),
			);
	},
	shouldReload: ({ cause }) => cause === "enter",
	component: () => {
		const project = getRouteApi("/editor/$projectId").useLoaderData();
		return (
			<EditorProjectProvider loaded={project}>
				<EditorProjectReplacementBoundary>
					<EditorGraphProvider>
						<ProjectResourceUrlProvider>
							<EditorShell>
								<Outlet />
							</EditorShell>
						</ProjectResourceUrlProvider>
					</EditorGraphProvider>
				</EditorProjectReplacementBoundary>
			</EditorProjectProvider>
		);
	},
	errorComponent: ({ error }) => <EditorProjectErrorPage error={error} />,
});

const EditorProjectErrorPage = ({ error }: { readonly error: unknown }) => {
	const navigation = useEditorHostNavigation();
	return (
		<main
			className="grid h-full place-items-center bg-canvas p-[var(--ak-viewport-padding)] text-foreground"
			data-ui="EditorProjectErrorPage"
		>
			<section className="w-full max-w-xl rounded-2xl border border-danger/40 bg-surface p-6 shadow-2xl">
				<h1 className="text-2xl font-semibold">
					<Tx label="Editor project could not be opened" />
				</h1>
				<p className="mt-3 break-words text-sm leading-6 text-danger">
					{error instanceof Error ? error.message : String(error)}
				</p>
				<div className="mt-6 flex flex-wrap gap-3">
					<Button
						onClick={() => {
							void navigation
								.leaveFn("back")
								.catch((cause) =>
									console.error(
										"Editor recovery could not return to its host.",
										cause,
									),
								);
						}}
					>
						<Tx label="Back" />
					</Button>
				</div>
			</section>
		</main>
	);
};
