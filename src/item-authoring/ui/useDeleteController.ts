import { use, useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { RegistryContext } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { deleteEditorItemFx } from "~/item-authoring/fx/deleteEditorItemFx";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useDeleteController {
	export interface Props {
		readonly item: ItemSchema.Type;
	}

	export interface Output {
		readonly blockers: ReadonlyArray<readDeleteBlockersFn.Blocker>;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
		readonly confirming: "safe" | "force" | null;
		readonly deleting: boolean;
		readonly error: unknown;
		readonly forceImpact: forceDeleteFx.Impact;
		readonly openFn: (force: boolean) => void;
		readonly project: ProjectPayloadSchema.Type;
	}
}

/** Owns one exact Item confirmation; admitted persistence keeps its Effect-owned settlement. */
export const useDeleteController = ({
	item,
}: useDeleteController.Props): useDeleteController.Output => {
	const project = useEditorProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const studioEntry = useStudioEntry();
	const owner = useMemo(
		() => ({
			active: false,
			releaseFn: (): void => undefined,
			state: AtomRef.make<{
				readonly confirming: "safe" | "force" | null;
				readonly result: AsyncResult.AsyncResult<void, unknown>;
			}>({
				confirming: null,
				result: AsyncResult.initial(),
			}),
		}),
		[
			project,
			item,
			router,
			navigation.enabled,
			studioEntry,
		],
	);
	const readResultFn = useCallback(
		() => owner.state.value,
		[
			owner,
		],
	);
	const subscribeResultFn = useCallback(
		(listenerFn: () => void) => owner.state.subscribe(listenerFn),
		[
			owner,
		],
	);
	const state = useSyncExternalStore(subscribeResultFn, readResultFn, readResultFn);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			owner.releaseFn();
		};
	}, [
		owner,
	]);
	const isCurrentFn = useCallback(() => {
		if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
		if (registry.get(EditorProjectAtom(project.projectId)) !== project) return false;
		if (project.config.itemById.get(item.uid) !== item) return false;
		const routeId = resolvePath(
			studioEntry,
			"./editor/items/$itemUid/detail/$sectionId",
			"preserve",
		);
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId &&
					"itemUid" in match.params &&
					match.params.itemUid === item.uid &&
					"sectionId" in match.params &&
					match.params.sectionId === "delete",
			);
	}, [
		owner,
		navigation,
		registry,
		project,
		item,
		studioEntry,
		router,
	]);
	const blockers = useMemo(
		() =>
			readDeleteBlockersFn({
				config: project.config,
				itemUid: item.uid,
			}),
		[
			item.uid,
			project.config,
		],
	);
	const forceImpact = useMemo(
		() =>
			RendererRuntime.runSync(
				forceDeleteFx({
					config: project.config,
					itemUid: item.uid,
				}),
			).impact,
		[
			item.uid,
			project.config,
		],
	);
	const openFn = useCallback(
		(force: boolean) => {
			if (
				!isCurrentFn() ||
				owner.state.value !== state ||
				state.confirming !== null ||
				state.result.waiting
			)
				return;
			if (!force && blockers.length > 0) return;
			owner.state.set({
				confirming: force ? "force" : "safe",
				result: AsyncResult.initial(),
			});
		},
		[
			isCurrentFn,
			owner,
			state,
			blockers.length,
		],
	);
	const cancelFn = useCallback(() => {
		if (!isCurrentFn() || owner.state.value !== state || state.result.waiting) return;
		owner.state.set({
			confirming: null,
			result: AsyncResult.initial(),
		});
	}, [
		isCurrentFn,
		owner,
		state,
	]);
	const confirmFn = useCallback(async () => {
		if (
			!isCurrentFn() ||
			owner.state.value !== state ||
			state.confirming === null ||
			state.result.waiting
		)
			return;
		if (state.confirming === "safe" && blockers.length > 0) return;
		const pending = {
			confirming: state.confirming,
			result: AsyncResult.initial<void, unknown>(true),
		};
		// The dialog snapshot owns same-tick admission; old Cancel/Confirm cannot borrow a reopened dialog.
		owner.state.set(pending);
		try {
			const exit = await RendererRuntime.runPromiseExit(
				deleteEditorItemFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					itemUid: item.uid,
					force: state.confirming === "force",
					onDeletedFn: async () => {
						if (!isCurrentFn()) return;
						const origin = router.history.location;
						const target = router.buildLocation({
							from: studioEntry,
							to: "./editor/items/list",
							params: {
								projectId: project.projectId,
							},
						});
						let active = true;
						// History retains captured blockers across awaits, even after their unregistration.
						const stopFn = router.history.block({
							enableBeforeUnload: false,
							blockerFn: ({ nextLocation }) =>
								nextLocation.href === target.publicHref &&
								(!active || !isCurrentFn() || router.history.location !== origin),
						});
						const releaseFn = () => {
							active = false;
							stopFn();
						};
						owner.releaseFn = releaseFn;
						try {
							await router.commitLocation({
								...target,
								replace: true,
							});
						} finally {
							releaseFn();
						}
					},
				}).pipe(Effect.asVoid),
			);
			if (isCurrentFn())
				owner.state.set({
					confirming: state.confirming,
					result: AsyncResult.fromExit(exit),
				});
			else if (
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause) &&
				Option.isNone(readExactCauseFailureFn(exit.cause))
			)
				console.error("Retired Item deletion failed.", exit.cause);
		} finally {
			// Retirement releases this claim without publishing its outcome into a successor.
			if (owner.state.value === pending)
				owner.state.set({
					confirming: null,
					result: AsyncResult.initial(),
				});
		}
	}, [
		blockers.length,
		state,
		studioEntry,
		project,
		item,
		owner,
		isCurrentFn,
		router,
	]);
	return {
		blockers,
		forceImpact,
		project,
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		openFn,
		cancelFn,
		confirmFn,
	};
};
