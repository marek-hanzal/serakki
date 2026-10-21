import { RegistryContext, useAtomRef } from "@effect/atom-react";
import { resolvePath, useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~/authoring-shell/ui/useStudioReturnNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readTemplateCommandFailureFn } from "~/template-authoring/fn/readTemplateCommandFailureFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { copyTemplateFx } from "~/template-authoring/fx/copyTemplateFx";
import { deleteTemplateFx } from "~/template-authoring/fx/deleteTemplateFx";

export namespace useTemplateCommands {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly pendingUid?: string;
		readonly error?: string;
		readonly copyFn: (templateUid: string) => Promise<void>;
		readonly deleteFn: (templateUid: string) => Promise<void>;
	}
}

/** One routed command admission; canonical publication precedes the accepted command's return. */
export const useTemplateCommands = ({
	project,
}: useTemplateCommands.Props): useTemplateCommands.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const owner = useMemo(() => {
		const value: {
			controller?: AbortController;
			state: AtomRef.AtomRef<{
				readonly pendingUid?: string;
				readonly result: AsyncResult.AsyncResult<void, unknown>;
			}>;
		} = {
			state: AtomRef.make<{
				readonly pendingUid?: string;
				readonly result: AsyncResult.AsyncResult<void, unknown>;
			}>({
				result: AsyncResult.initial(),
			}),
		};
		return value;
	}, [
		project.projectId,
		source,
		navigation.enabled,
		router,
		studioEntry,
	]);
	const state = useAtomRef(owner.state);
	useLayoutEffect(() => {
		return () => {
			owner.controller?.abort();
		};
	}, [
		owner,
	]);
	const ownsSourceFn = useCallback(
		() => navigation.enabled && navigation.canNavigateFn() && router.state.location === source,
		[
			navigation,
			router,
			source,
		],
	);
	const { isCurrentFn, returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn,
	});
	const runFn = useCallback(
		async (command: "copy" | "delete", templateUid: string) => {
			if (
				!isCurrentFn() ||
				owner.controller !== undefined ||
				registry.get(StudioProjectAtom(project.projectId)) !== project
			)
				return;
			if (!project.config.templates?.some((entry) => entry.uid === templateUid)) return;
			const listId = resolvePath(studioEntry, "./templates", "preserve");
			const detailId = resolvePath(
				studioEntry,
				"./templates/$templateUid/detail/$sectionId",
				"preserve",
			);
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							"projectId" in match.params &&
							match.params.projectId === project.projectId &&
							((command === "copy" && match.routeId === listId) ||
								(match.routeId === detailId &&
									"templateUid" in match.params &&
									match.params.templateUid === templateUid &&
									"sectionId" in match.params &&
									(command === "delete"
										? match.params.sectionId === "delete"
										: match.params.sectionId !== "delete"))),
					)
			)
				return;
			const controller = new AbortController();
			owner.controller = controller;
			owner.state.set({
				pendingUid: templateUid,
				result: AsyncResult.initial(true),
			});
			const failFn = (cause: Cause.Cause<unknown>) => {
				if (controller.signal.aborted && Cause.hasInterruptsOnly(cause)) return;
				if (!isCurrentFn()) {
					if (Option.isNone(readTemplateCommandFailureFn(cause)))
						console.error("Retired template command failed.", cause);
					return;
				}
				owner.state.set({
					result: AsyncResult.fromExit(Exit.failCause(cause)),
				});
			};
			try {
				const exit = await RendererRuntime.runPromiseExit(
					command === "copy"
						? copyTemplateFx(project, templateUid)
						: deleteTemplateFx(project, templateUid),
					{
						signal: controller.signal,
					},
				);
				if (Exit.isFailure(exit)) {
					failFn(exit.cause);
					return;
				}
				if (!isCurrentFn()) return;
				// Own publication replaces the project snapshot; the still-routed command retains only its return lease.
				const target =
					command === "copy" && exit.value !== undefined
						? router.buildLocation({
								from: studioEntry,
								to: "./templates/$templateUid/form/$sectionId",
								params: {
									projectId: project.projectId,
									templateUid: exit.value,
									sectionId: "general",
								},
							})
						: router.buildLocation({
								from: studioEntry,
								to: "./templates",
								params: {
									projectId: project.projectId,
								},
							});
				await returnFn(target);
			} catch (cause) {
				failFn(Cause.isCause(cause) ? cause : Cause.die(cause));
			} finally {
				if (owner.controller === controller) {
					owner.controller = undefined;
					if (owner.state.value.result.waiting)
						owner.state.set({
							result: AsyncResult.initial(),
						});
				}
			}
		},
		[
			isCurrentFn,
			owner,
			registry,
			project,
			studioEntry,
			router,
			returnFn,
		],
	);
	const copyFn = useCallback(
		(templateUid: string) => runFn("copy", templateUid),
		[
			runFn,
		],
	);
	const deleteFn = useCallback(
		(templateUid: string) => runFn("delete", templateUid),
		[
			runFn,
		],
	);
	const error = AsyncResult.isFailure(state.result)
		? readTemplateCommandFailureFn(state.result.cause)
		: Option.none();
	if (AsyncResult.isFailure(state.result) && Option.isNone(error)) throw state.result.cause;
	return {
		pendingUid: state.pendingUid,
		error: Option.isSome(error) ? error.value.message : undefined,
		copyFn,
		deleteFn,
	};
};
