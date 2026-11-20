// long-file: 260 lines; one rename dialog session: open/cancel admission, the unsaved-change decision, the admitted namespace write and its terminal route share one owner lifetime.
import { RegistryContext } from "@effect/atom-react";
import { resolvePath, useNavigate, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { renameProjectIdentityFx } from "~studio/project-authoring/fx/renameProjectIdentityFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useProjectIdentityRenameController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly cancelFn: () => void;
		readonly confirming: boolean;
		readonly error: unknown;
		readonly openFn: () => void;
		readonly pending: boolean;
		readonly renameFn: (newProjectId: string) => Promise<void>;
	}
}

/** The dialog owns admission; accepted namespace replacement owns its terminal route and release. */
export const useProjectIdentityRenameController = ({
	project,
}: useProjectIdentityRenameController.Props): useProjectIdentityRenameController.Output => {
	const studioEntry = useStudioEntry();
	const navigateFn = useNavigate();
	const router = useRouter();
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const unsavedOwner = useStudioUnsavedChangesOwner();
	const owner = useMemo(
		() => ({
			active: false,
			state: AtomRef.make<{
				readonly confirming: boolean;
				readonly result: AsyncResult.AsyncResult<void, unknown>;
			}>({
				confirming: false,
				result: AsyncResult.initial(),
			}),
		}),
		[
			project,
			router,
			studioEntry,
		],
	);
	const admissionOwner = useMemo(
		() => ({
			active: false,
		}),
		[
			owner,
			navigation.enabled,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useLayoutEffect(() => {
		admissionOwner.active = true;
		return () => {
			admissionOwner.active = false;
		};
	}, [
		admissionOwner,
	]);
	const readStateFn = useCallback(
		() => owner.state.value,
		[
			owner,
		],
	);
	const subscribeStateFn = useCallback(
		(notifyFn: () => void) => owner.state.subscribe(notifyFn),
		[
			owner,
		],
	);
	const state = useSyncExternalStore(subscribeStateFn, readStateFn, readStateFn);
	const isCurrentFn = useCallback(
		() =>
			owner.active &&
			registry.get(StudioProjectAtom(project.projectId)) === project &&
			router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.fullPath ===
							resolvePath(studioEntry, "./project/detail/$sectionId", "preserve") &&
						"projectId" in match.params &&
						match.params.projectId === project.projectId &&
						"sectionId" in match.params &&
						match.params.sectionId === "general",
				),
		[
			owner,
			registry,
			project,
			router,
			studioEntry,
		],
	);
	const canAdmitFn = useCallback(
		() =>
			admissionOwner.active &&
			navigation.enabled &&
			navigation.canNavigateFn() &&
			isCurrentFn(),
		[
			admissionOwner,
			navigation,
			isCurrentFn,
		],
	);
	const openFn = useCallback(() => {
		if (
			!canAdmitFn() ||
			owner.state.value !== state ||
			state.confirming ||
			state.result.waiting
		)
			return;
		owner.state.set({
			confirming: true,
			result: AsyncResult.initial(),
		});
	}, [
		canAdmitFn,
		owner,
		state,
	]);
	const cancelFn = useCallback(() => {
		if (!canAdmitFn() || owner.state.value !== state || state.result.waiting) return;
		owner.state.set({
			confirming: false,
			result: AsyncResult.initial(),
		});
	}, [
		canAdmitFn,
		owner,
		state,
	]);
	const renameFn = useCallback(
		async (newProjectId: string) => {
			if (
				!canAdmitFn() ||
				owner.state.value !== state ||
				!state.confirming ||
				state.result.waiting
			)
				return;
			const pending = {
				confirming: true,
				result: AsyncResult.initial<void, unknown>(true),
			};
			// Claim before the unsaved decision; duplicate submits cannot share the same prompt and both rename.
			owner.state.set(pending);
			try {
				if (!(await unsavedOwner.requestLeaveFn())) return;
				// The prompt retires ordinary callbacks, but this exact attempt may continue after its own decision.
				if (!isCurrentFn() || owner.state.value !== pending || !navigation.canNavigateFn())
					return;
				const exit = await RendererRuntime.runPromiseExit(
					Effect.gen(function* () {
						const admission = yield* ProjectWriteAdmission;
						return yield* Effect.acquireUseRelease(
							admission.acquireIdentityRenameFx(
								() => router.state.status === "pending",
							),
							() =>
								renameProjectIdentityFx({
									projectId: project.projectId,
									config: serializeGameConfigFn(project.config),
									expectedRevision: project.revision,
									newProjectId,
								}).pipe(
									Effect.tap((commit) =>
										Effect.tryPromise({
											try: () =>
												navigateFn({
													from: studioEntry,
													to: "./project/detail/$sectionId",
													params: {
														projectId: commit.projectId,
														sectionId: "general",
													},
													ignoreBlocker: true,
													replace: true,
												}),
											catch: (cause) => cause,
										}),
									),
									// A committed namespace reaches its new route before another replacement can start.
									Effect.uninterruptible,
								),
							(releaseFx) => releaseFx,
						);
					}).pipe(Effect.asVoid),
				);
				if (isCurrentFn())
					owner.state.set({
						confirming: true,
						result: AsyncResult.fromExit(exit),
					});
				else if (
					Exit.isFailure(exit) &&
					!Cause.hasInterruptsOnly(exit.cause) &&
					Option.isNone(readExactCauseFailureFn(exit.cause))
				)
					console.error("Retired project identity rename failed.", exit.cause);
			} finally {
				if (owner.state.value === pending)
					owner.state.set({
						confirming: state.confirming,
						result: AsyncResult.initial(),
					});
			}
		},
		[
			canAdmitFn,
			owner,
			state,
			unsavedOwner,
			isCurrentFn,
			navigation,
			project,
			router,
			navigateFn,
			studioEntry,
		],
	);
	return {
		cancelFn,
		confirming: state.confirming,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		openFn,
		pending: state.result.waiting,
		renameFn,
	};
};
