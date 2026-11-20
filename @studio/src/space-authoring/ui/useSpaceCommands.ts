import { RegistryContext, useAtomRef } from "@effect/atom-react";
import { resolvePath, useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { isMatching, P } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readProjectCommandFailureFn } from "~studio/project-authoring/fn/readProjectCommandFailureFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { copySpaceFx } from "~studio/space-authoring/fx/copySpaceFx";
import { deleteSpaceFx } from "~studio/space-authoring/fx/deleteSpaceFx";

export namespace useSpaceCommands {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly pendingUid?: number;
		readonly error?: string;
		readonly copyFn: (spaceUid: number) => Promise<void>;
		readonly deleteFn: (spaceUid: number) => Promise<void>;
	}
}

interface SpaceCommandState {
	readonly pendingUid?: number;
	readonly result: AsyncResult.AsyncResult<void, unknown>;
}

/** One routed command admission; canonical publication precedes the accepted command's return. */
export const useSpaceCommands = ({ project }: useSpaceCommands.Props): useSpaceCommands.Output => {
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
			state: AtomRef.AtomRef<SpaceCommandState>;
		} = {
			state: AtomRef.make<SpaceCommandState>({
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
		async (command: "copy" | "delete", spaceUid: number) => {
			if (
				!isCurrentFn() ||
				owner.controller !== undefined ||
				registry.get(StudioProjectAtom(project.projectId)) !== project
			)
				return;
			if (!project.config.spaces?.some((entry) => entry.uid === spaceUid)) return;
			const listId = resolvePath(studioEntry, "./spaces", "preserve");
			const detailId = resolvePath(
				studioEntry,
				"./spaces/$spaceUid/detail/$sectionId",
				"preserve",
			);
			if (
				!router.matchRoutes(router.state.location).some(
					(match) =>
						isMatching(
							{
								projectId: project.projectId,
							},
							match.params,
						) &&
						((command === "copy" && match.fullPath === listId) ||
							(match.fullPath === detailId &&
								isMatching(
									{
										spaceUid,
										sectionId:
											command === "delete" ? "delete" : P.not("delete"),
									},
									match.params,
								))),
				)
			)
				return;
			const controller = new AbortController();
			owner.controller = controller;
			owner.state.set({
				pendingUid: spaceUid,
				result: AsyncResult.initial(true),
			});
			const failFn = (cause: Cause.Cause<unknown>) => {
				if (controller.signal.aborted && Cause.hasInterruptsOnly(cause)) return;
				if (!isCurrentFn()) {
					if (Option.isNone(readProjectCommandFailureFn(cause)))
						console.error("Retired space command failed.", cause);
					return;
				}
				owner.state.set({
					result: AsyncResult.fromExit(Exit.failCause(cause)),
				});
			};
			try {
				const exit = await RendererRuntime.runPromiseExit(
					command === "copy"
						? copySpaceFx(project, spaceUid)
						: deleteSpaceFx(project, spaceUid),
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
								to: "./spaces/$spaceUid/form/$sectionId",
								params: {
									projectId: project.projectId,
									spaceUid: exit.value,
									sectionId: "general",
								},
							})
						: router.buildLocation({
								from: studioEntry,
								to: "./spaces",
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
		(spaceUid: number) => runFn("copy", spaceUid),
		[
			runFn,
		],
	);
	const deleteFn = useCallback(
		(spaceUid: number) => runFn("delete", spaceUid),
		[
			runFn,
		],
	);
	const error = AsyncResult.isFailure(state.result)
		? readProjectCommandFailureFn(state.result.cause)
		: Option.none();
	if (AsyncResult.isFailure(state.result) && Option.isNone(error)) throw state.result.cause;
	return {
		pendingUid: state.pendingUid,
		error: Option.isSome(error) ? error.value.message : undefined,
		copyFn,
		deleteFn,
	};
};
