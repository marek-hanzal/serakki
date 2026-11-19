import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useAtomSet } from "@effect/atom-react";
import { Effect } from "effect";
import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProjectRefreshController } from "~studio/authoring-session/ui/useStudioProjectRefreshController";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useStudioHostNavigation } from "~studio/authoring-shell/ui/useStudioHostNavigation";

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
			readonly backFn: () => void;
			readonly closeFn: () => void;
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
	const lifetime = useMemo(() => {
		const pending = AtomRef.make(false);
		return {
			pending,
			signal: AbortSignal.abort(),
			readPendingFn: () => pending.value,
			subscribePendingFn: (notifyFn: () => void) => pending.subscribe(notifyFn),
		};
	}, [
		projectId,
		owner,
		hostNavigation,
	]);
	// One visit owns synchronous admission and its UI projection; retirement only revokes handoff.
	useLayoutEffect(() => {
		const controller = new AbortController();
		lifetime.signal = controller.signal;
		return () => controller.abort();
	}, [
		lifetime,
	]);
	const exitPending = useSyncExternalStore(
		lifetime.subscribePendingFn,
		lifetime.readPendingFn,
		lifetime.readPendingFn,
	);
	const refresh = useStudioProjectRefreshController({
		blocked: exitPending,
		isBlockedFn: lifetime.readPendingFn,
		projectId,
	});
	// Descendant callbacks read command admission directly, including before React publishes pending.
	const canNavigateFn = useCallback(
		() =>
			!lifetime.signal.aborted &&
			!lifetime.pending.value &&
			!refresh.isPendingFn() &&
			!writeAdmission.isNavigationBlockedFn() &&
			!owner.getSnapshotFn().promptOpen,
		[
			lifetime,
			refresh.isPendingFn,
			writeAdmission,
			owner,
		],
	);

	const closeFn = useCallback(
		async (reason: "exit" | "back") => {
			const signal = lifetime.signal;
			if (signal.aborted) return;
			if (
				lifetime.pending.value ||
				refresh.isPendingFn() ||
				writeAdmission.isNavigationBlockedFn()
			)
				return;
			lifetime.pending.set(true);
			try {
				if (!(await owner.requestLeaveFn()) || signal.aborted) return;
				while (true) {
					await waitForProjectWritesFn(projectId);
					if (signal.aborted || writeAdmission.isNavigationBlockedFn()) return;
					owner.refreshFn();
					if (!owner.getSnapshotFn().hasDirtySession) {
						await hostNavigation.leaveFn(reason, signal);
						return;
					}
					// Save or Discard may admit more work; settle it before checking current drafts again.
					if (!(await owner.requestLeaveFn()) || signal.aborted) return;
				}
			} catch {
				// A failed write wait or host leave keeps the Studio available for another attempt.
			} finally {
				if (!signal.aborted) lifetime.pending.set(false);
			}
		},
		[
			lifetime,
			projectId,
			refresh.isPendingFn,
			writeAdmission,
			owner,
			waitForProjectWritesFn,
			hostNavigation,
		],
	);
	const exit = useMemo(
		() => ({
			backFn: () => void closeFn("back"),
			closeFn: () => void closeFn("exit"),
			disabled: exitPending || refresh.pending,
			pending: exitPending,
		}),
		[
			closeFn,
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
