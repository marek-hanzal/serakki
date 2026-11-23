import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { useAtomSet } from "@effect/atom-react";
import { Effect } from "effect";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioProjectRefreshController } from "~studio/authoring-session/ui/useStudioProjectRefreshController";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useStudioHostNavigation } from "~studio/authoring-shell/ui/useStudioHostNavigation";
import { useStudioProjectRoute } from "~studio/authoring-shell/ui/useStudioProjectRoute";

import * as Atom from "effect/reactivity/Atom";
import * as AtomRef from "effect/reactivity/AtomRef";

const waitForStudioProjectWritesCommandAtom = RendererCommandRuntime.fn((projectId: string) =>
	Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		yield* repository.awaitProjectIdleFx(projectId);
	}),
).pipe(Atom.setIdleTTL(0));

export namespace useStudioShellCommands {
	export interface Props {
		readonly projectId: string;
	}

	export interface Output {
		readonly canNavigateFn: () => boolean;
		readonly exit: {
			readonly exitFn: () => void;
			readonly disabled: boolean;
			readonly pending: boolean;
		};
		readonly refresh: {
			readonly disabled: boolean;
			readonly pending: boolean;
			readonly refreshFn?: () => void;
			readonly tooltip: string;
		};
	}
}

/** Coordinates mutually exclusive project refresh and controlled Studio exit commands. */
export const useStudioShellCommands = ({
	projectId,
}: useStudioShellCommands.Props): useStudioShellCommands.Output => {
	const owner = useStudioUnsavedChangesOwner();
	const writeAdmission = RendererRuntime.runSync(ProjectWriteAdmission);
	const hostNavigation = useStudioHostNavigation();
	const waitForProjectWritesFn = useAtomSet(waitForStudioProjectWritesCommandAtom, {
		mode: "promise",
	});
	const project = useStudioProjectRoute(projectId);
	// The project whose exit is in flight: a successor project owns a separate exit.
	const [exitProject] = useState(() => AtomRef.make<string | undefined>(undefined));
	const isExitPendingFn = useCallback(
		() => exitProject.value === projectId,
		[
			exitProject,
			projectId,
		],
	);
	const subscribeExitFn = useCallback(
		(notifyFn: () => void) => exitProject.subscribe(notifyFn),
		[
			exitProject,
		],
	);
	const exitPending = useSyncExternalStore(subscribeExitFn, isExitPendingFn, isExitPendingFn);
	const refresh = useStudioProjectRefreshController({
		blocked: exitPending,
		isBlockedFn: isExitPendingFn,
		projectId,
	});
	// Descendant callbacks read command admission directly, including before React publishes pending.
	const canNavigateFn = useCallback(
		() =>
			!isExitPendingFn() &&
			!refresh.isPendingFn() &&
			!writeAdmission.isNavigationBlockedFn() &&
			!owner.getSnapshotFn().promptOpen,
		[
			isExitPendingFn,
			refresh.isPendingFn,
			writeAdmission,
			owner,
		],
	);

	const leaveFn = useCallback(async () => {
		if (isExitPendingFn() || refresh.isPendingFn() || writeAdmission.isNavigationBlockedFn())
			return;
		exitProject.set(projectId);
		try {
			// Every await may end with the Router already on another project or outside Studio.
			if (!(await owner.requestLeaveFn()) || !project.ownsFn()) return;
			while (true) {
				await waitForProjectWritesFn(projectId);
				if (!project.ownsFn() || writeAdmission.isNavigationBlockedFn()) return;
				owner.refreshFn();
				if (!owner.getSnapshotFn().hasDirtySession) {
					await hostNavigation.leaveFn();
					return;
				}
				// Save or Discard may admit more work; settle it before checking current drafts again.
				if (!(await owner.requestLeaveFn()) || !project.ownsFn()) return;
			}
		} catch {
			// A failed write wait or host leave keeps the Studio available for another attempt.
		} finally {
			if (exitProject.value === projectId) exitProject.set(undefined);
		}
	}, [
		isExitPendingFn,
		exitProject,
		projectId,
		project.ownsFn,
		refresh.isPendingFn,
		writeAdmission,
		owner,
		waitForProjectWritesFn,
		hostNavigation,
	]);
	const exit = useMemo(
		() => ({
			exitFn: () => void leaveFn(),
			disabled: exitPending || refresh.pending,
			pending: exitPending,
		}),
		[
			leaveFn,
			exitPending,
			refresh.pending,
		],
	);

	return {
		canNavigateFn,
		exit,
		refresh: {
			disabled: refresh.disabled,
			pending: refresh.pending,
			refreshFn: refresh.refreshFn,
			tooltip: refresh.tooltip,
		},
	};
};
