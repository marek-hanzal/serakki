import { StudioProjectContext } from "~studio/authoring-session/ui/StudioProjectContext";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { useAtom } from "@effect/atom-react";
import { Effect, Fiber, Option } from "effect";
import { createElement, useLayoutEffect, useMemo, type PropsWithChildren } from "react";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createStudioProjectSearchFx } from "~studio/project-search/fx/createStudioProjectSearchFx";

/** Publishes one committed repository snapshot to the mounted Studio tree. */
export const StudioProjectProvider = ({
	children,
	loaded,
}: PropsWithChildren<{
	readonly loaded: ProjectPayloadSchema.Type;
}>) => {
	const [project, publishFn] = useAtom(StudioProjectAtom(loaded.projectId));
	const snapshot = project ?? loaded;
	// Object identity is the publication boundary, including same-revision Refresh.
	const value = useMemo(
		() => ({
			project: snapshot,
			search: RendererRuntime.runSync(createStudioProjectSearchFx(snapshot)),
		}),
		[
			snapshot,
		],
	);
	useLayoutEffect(() => {
		const projectId = loaded.projectId;
		const selected = RendererRuntime.runSync(Effect.serviceOption(StudioMcp));
		if (Option.isNone(selected)) return;
		const mcp = selected.value;
		void RendererRuntime.runPromise(mcp.setProjectContextFx(projectId)).catch((cause) =>
			console.error("Serakki Studio MCP project context could not be set.", cause),
		);
		return () => {
			void RendererRuntime.runPromise(mcp.clearProjectContextFx(projectId)).catch((cause) =>
				console.error("Serakki Studio MCP project context could not be cleared.", cause),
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
				readStudioProjectSourceFx(projectId).pipe(
					Effect.tap((fresh) =>
						Effect.flatMap(ApplicationDiagnostics, (diagnostics) =>
							diagnostics.writeApplicationLogFx({
								level: "info",
								message: "Studio project source published",
								body: JSON.stringify({
									projectId,
									revision: fresh.revision,
								}),
							}),
						),
					),
				),
				{
					signal: abortController.signal,
				},
			).catch((cause) => {
				if (!abortController.signal.aborted)
					console.error(
						"Serakki Studio project could not publish a native write.",
						cause,
					);
			});
		};
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.gen(function* () {
					const subscribeProjectChangesFx = Option.getOrUndefined(
						yield* Effect.serviceOption(StudioProjectHost),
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
	return createElement(StudioProjectContext, {
		children,
		value,
	});
};
