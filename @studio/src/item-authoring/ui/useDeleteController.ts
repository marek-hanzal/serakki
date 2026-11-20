import { use, useCallback, useMemo } from "react";
import { RegistryContext, useAtomRef } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { deleteStudioItemFx } from "~studio/item-authoring/fx/deleteStudioItemFx";
import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";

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
		readonly forceImpact: forceDeleteFx.Impact | undefined;
		readonly openFn: (force: boolean) => void;
		readonly project: ProjectPayloadSchema.Type;
	}
}

/** Owns one exact Item confirmation; admitted persistence keeps its Effect-owned settlement. */
export const useDeleteController = ({
	item,
}: useDeleteController.Props): useDeleteController.Output => {
	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const studioEntry = useStudioEntry();
	const owner = useMemo(
		() => ({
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
	const state = useAtomRef(owner.state);
	const ownsSourceFn = useCallback(() => {
		if (!navigation.enabled || !navigation.canNavigateFn()) return false;
		if (registry.get(StudioProjectAtom(project.projectId)) !== project) return false;
		if (project.config.itemById.get(item.uid) !== item) return false;
		const fullPath = resolvePath(studioEntry, "./items/$itemUid/detail/$sectionId", "preserve");
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.fullPath === fullPath &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId &&
					"itemUid" in match.params &&
					match.params.itemUid === item.uid &&
					"sectionId" in match.params &&
					match.params.sectionId === "delete",
			);
	}, [
		navigation,
		registry,
		project,
		item,
		studioEntry,
		router,
	]);
	const { isCurrentFn, returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn,
	});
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
			blockers.some((blocker) => !blocker.forceDeletable)
				? undefined
				: RendererRuntime.runSync(
						forceDeleteFx({
							config: project.config,
							itemUid: item.uid,
						}).pipe(
							Effect.map(({ impact }) => impact),
							Effect.catchTag("StudioProjectRepositoryError", () =>
								Effect.succeed(undefined),
							),
						),
					),
		[
			blockers,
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
			if (force && forceImpact === undefined) return;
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
			forceImpact,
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
		if (state.confirming === "force" && forceImpact === undefined) return;
		const pending = {
			confirming: state.confirming,
			result: AsyncResult.initial<void, unknown>(true),
		};
		// The dialog snapshot owns same-tick admission; old Cancel/Confirm cannot borrow a reopened dialog.
		owner.state.set(pending);
		try {
			const exit = await RendererRuntime.runPromiseExit(
				deleteStudioItemFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					itemUid: item.uid,
					force: state.confirming === "force",
					onDeletedFn: async () => {
						if (!isCurrentFn()) return;
						const target = router.buildLocation({
							from: studioEntry,
							to: "./items/list",
							params: {
								projectId: project.projectId,
							},
						});
						await returnFn(target, true);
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
		forceImpact,
		state,
		studioEntry,
		project,
		item,
		owner,
		isCurrentFn,
		returnFn,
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
