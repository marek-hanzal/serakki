import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useAtomSet } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorProjectRefreshController } from "~/authoring-session/ui/useEditorProjectRefreshController";
import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useEditorHostNavigation } from "~/authoring-shell/ui/EditorHostNavigation";

const waitForEditorProjectWritesCommandAtom = RendererCommandRuntime.fn(() =>
	Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		yield* repository.awaitIdleFx;
	}),
).pipe(Atom.setIdleTTL(0));

export namespace useEditorShellCommands {
	export interface Props {
		readonly projectId: string;
	}

	export interface Output {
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

/** Coordinates mutually exclusive project refresh and controlled Editor exit commands. */
export const useEditorShellCommands = ({
	projectId,
}: useEditorShellCommands.Props): useEditorShellCommands.Output => {
	const owner = useEditorUnsavedChangesOwner();
	const writeAdmission = RendererRuntime.runSync(ProjectWriteAdmission);
	const hostNavigation = useEditorHostNavigation();
	const waitForProjectWritesFn = useAtomSet(waitForEditorProjectWritesCommandAtom, {
		mode: "promise",
	});
	const [exitPending, setExitPendingFn] = useState(false);
	const lifetimeRef = useRef<AbortController | undefined>(undefined);
	// Retirement revokes this shell's handoff without canceling the accepted writes it joins.
	useLayoutEffect(() => {
		const lifetime = new AbortController();
		lifetimeRef.current = lifetime;
		setExitPendingFn(false);
		return () => lifetime.abort();
	}, [
		projectId,
		owner,
		hostNavigation,
	]);
	const refresh = useEditorProjectRefreshController({
		blocked: exitPending,
		projectId,
	});

	const closeFn = useCallback(
		async (reason: "exit" | "back") => {
			const signal = lifetimeRef.current?.signal;
			if (signal === undefined || signal.aborted) return;
			if (exitPending || refresh.pending || writeAdmission.isNavigationBlockedFn()) return;
			setExitPendingFn(true);
			try {
				if (!(await owner.requestLeaveFn()) || signal.aborted) return;
				while (true) {
					await waitForProjectWritesFn(undefined);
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
				// A failed write wait or host leave keeps the Editor available for another attempt.
			} finally {
				if (!signal.aborted) setExitPendingFn(false);
			}
		},
		[
			exitPending,
			refresh.pending,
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
		exit,
		refresh: {
			disabled: refresh.disabled,
			pending: refresh.pending,
			refreshFn: refresh.refreshFn,
			tooltip: refresh.tooltip,
		},
	};
};
