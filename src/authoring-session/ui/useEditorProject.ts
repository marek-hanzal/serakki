import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { writeApplicationLogFx } from "~/application-diagnostics/fx/writeApplicationLogFx";
import { useAtom } from "@effect/atom-react";
import { Effect, Fiber, Option } from "effect";
import {
	createContext,
	createElement,
	useContext,
	useLayoutEffect,
	useMemo,
	type PropsWithChildren,
} from "react";

import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";
import type { EditorProjectSearch } from "~/project-search/type/EditorProjectSearch";

/** Carries the latest canonical repository snapshot through one mounted project route. */
const EditorProjectContext = createContext<
	| {
			readonly project: ProjectPayloadSchema.Type;
			readonly search: EditorProjectSearch;
	  }
	| undefined
>(undefined);

/** Publishes one committed repository snapshot to the mounted editor tree. */
export const EditorProjectProvider = ({
	children,
	loaded,
}: PropsWithChildren<{
	readonly loaded: ProjectPayloadSchema.Type;
}>) => {
	const [project, publishFn] = useAtom(EditorProjectAtom(loaded.projectId));
	const snapshot = project ?? loaded;
	// Object identity is the publication boundary, including same-revision Refresh.
	const value = useMemo(
		() => ({
			project: snapshot,
			search: RendererRuntime.runSync(createEditorProjectSearchFx(snapshot)),
		}),
		[
			snapshot,
		],
	);
	useLayoutEffect(() => {
		const projectId = loaded.projectId;
		const selected = RendererRuntime.runSync(Effect.serviceOption(EditorMcp));
		if (Option.isNone(selected)) return;
		const mcp = selected.value;
		void RendererRuntime.runPromise(mcp.setProjectContextFx(projectId)).catch((cause) =>
			console.error("Serakki editor MCP project context could not be set.", cause),
		);
		return () => {
			void RendererRuntime.runPromise(mcp.clearProjectContextFx(projectId)).catch((cause) =>
				console.error("Serakki editor MCP project context could not be cleared.", cause),
			);
		};
	}, [
		loaded.projectId,
	]);
	useLayoutEffect(() => {
		publishFn({
			project: loaded,
			initialize: true,
		});
	}, [
		loaded,
		publishFn,
	]);
	useLayoutEffect(() => {
		const abortController = new AbortController();
		const onProjectChangedFn = (projectId: string) => {
			if (abortController.signal.aborted || projectId !== loaded.projectId) return;
			void RendererRuntime.runPromise(
				readEditorProjectSourceFx(projectId).pipe(
					Effect.tap((fresh) =>
						writeApplicationLogFx({
							level: "info",
							message: "Editor project source published",
							body: JSON.stringify({
								projectId,
								revision: fresh.revision,
							}),
						}),
					),
				),
				{
					signal: abortController.signal,
				},
			).catch((cause) => {
				if (!abortController.signal.aborted)
					console.error(
						"Serakki editor project could not publish a native write.",
						cause,
					);
			});
		};
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.gen(function* () {
					const subscribeProjectChangesFx = Option.getOrUndefined(
						yield* Effect.serviceOption(EditorProjectHost),
					)?.subscribeProjectChangesFx;
					if (subscribeProjectChangesFx === undefined) return;
					yield* subscribeProjectChangesFx(onProjectChangedFn, loaded.projectId);
					// Events do not replay writes accepted between the loader and this subscription.
					onProjectChangedFn(loaded.projectId);
					yield* Effect.never;
				}),
			),
		);
		return () => {
			abortController.abort();
			void RendererRuntime.runPromise(Fiber.interrupt(fiber));
		};
	}, [
		loaded.projectId,
	]);
	return createElement(EditorProjectContext, {
		children,
		value,
	});
};

/** Reads the latest canonical editor project snapshot published by its repository owner. */
export const useEditorProject = () => {
	const project = useContext(EditorProjectContext);
	if (project === undefined) throw new Error("Editor project provider is missing.");
	return project.project;
};

/** Shares catalog indexes across all consumers of the exact mounted publication. */
export const useEditorProjectSearch = (): EditorProjectSearch => {
	const project = useContext(EditorProjectContext);
	if (project === undefined) throw new Error("Editor project provider is missing.");
	return project.search;
};
