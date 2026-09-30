import { writeApplicationLogFx } from "~/application-diagnostics/fx/writeApplicationLogFx";
import { useAtom } from "@effect/atom-react";
import { Effect, Fiber } from "effect";
import {
	createContext,
	createElement,
	useContext,
	useLayoutEffect,
	type PropsWithChildren,
} from "react";

import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import type { Project } from "~/project-authoring/type/Project";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Carries the latest canonical repository snapshot through one mounted project route. */
const EditorProjectContext = createContext<Project | undefined>(undefined);

/** Publishes one committed repository snapshot to the mounted editor tree. */
export const EditorProjectProvider = ({
	children,
	loaded,
}: PropsWithChildren<{
	readonly loaded: Project;
}>) => {
	const [project, publishFn] = useAtom(EditorProjectAtom(loaded.projectId));
	useLayoutEffect(() => {
		const projectId = loaded.projectId;
		void RendererRuntime.runPromise(
			Effect.flatMap(EditorMcp, (mcp) => mcp.setProjectContextFx(projectId)),
		).catch((cause) =>
			console.error("Serakki editor MCP project context could not be set.", cause),
		);
		return () => {
			void RendererRuntime.runPromise(
				Effect.flatMap(EditorMcp, (mcp) => mcp.clearProjectContextFx(projectId)),
			).catch((cause) =>
				console.error("Serakki editor MCP project context could not be cleared.", cause),
			);
		};
	}, [
		loaded.projectId,
	]);
	useLayoutEffect(() => {
		publishFn({
			project: loaded,
		});
	}, [
		loaded,
		publishFn,
	]);
	useLayoutEffect(() => {
		let mounted = true;
		const onProjectChangedFn = (projectId: string) => {
			if (projectId !== loaded.projectId) return;
			void RendererRuntime.runPromise(
				readProjectFx({
					projectId,
				}).pipe(
					Effect.tap((fresh) =>
						writeApplicationLogFx({
							level: "info",
							message: "Editor project changed through MCP",
							body: JSON.stringify({
								projectId,
								revision: fresh.revision,
							}),
						}),
					),
				),
			)
				.then((fresh) => {
					if (!mounted) return;
					return RendererRuntime.runPromise(
						publishEditorProjectFx(projectId, {
							project: fresh,
						}),
					);
				})
				.catch((cause) =>
					console.error(
						"Serakki editor project could not refresh after an MCP write.",
						cause,
					),
				);
		};
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.flatMap(EditorProjectHost, (host) =>
					host.subscribeProjectChangesFx(onProjectChangedFn),
				).pipe(Effect.andThen(Effect.never)),
			),
		);
		return () => {
			mounted = false;
			void RendererRuntime.runPromise(Fiber.interrupt(fiber));
		};
	}, [
		loaded.projectId,
		publishFn,
	]);
	return createElement(EditorProjectContext, {
		children,
		value: project ?? loaded,
	});
};

/** Reads the latest canonical editor project snapshot published by its repository owner. */
export const useEditorProject = () => {
	const project = useContext(EditorProjectContext);
	if (project === undefined) throw new Error("Editor project provider is missing.");
	return project;
};
