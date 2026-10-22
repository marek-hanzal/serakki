import { RegistryContext } from "@effect/atom-react";
import { Cause, Exit, Option } from "effect";
import { use, useCallback, useLayoutEffect, useMemo, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useDirectoryPicker } from "~/browser/ui/useDirectoryPicker";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { exportStudioProjectFx } from "~/project-authoring/fx/exportStudioProjectFx";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useProjectExportController {
	export type State =
		| {
				readonly type: "idle";
		  }
		| {
				readonly type: "unsupported";
		  }
		| {
				readonly type: "picking";
		  }
		| {
				readonly type: "running";
				readonly progress: exportStudioProjectFx.Progress;
		  }
		| {
				readonly type: "cancelled";
		  }
		| {
				readonly type: "success";
				readonly result: exportStudioProjectFx.Result;
		  }
		| {
				readonly type: "failure";
				readonly message: string;
		  };

	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly state: State;
		readonly exportFn: () => void;
		readonly cancelFn: () => void;
		readonly closeFn: () => void;
	}
}

/** Owns the picker activation and one cancellable export until its streams and cleanup settle. */
export const useProjectExportController = ({
	project,
}: useProjectExportController.Props): useProjectExportController.Output => {
	const registry = use(RegistryContext);
	const translator = useTranslator();
	const picker = useDirectoryPicker();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "export",
	});
	const [state, setStateFn] = useState<useProjectExportController.State>({
		type: "idle",
	});
	const owner = useMemo<{
		active: boolean;
		request?: AbortController;
	}>(
		() => ({
			active: false,
		}),
		[
			project,
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		setStateFn({
			type: "idle",
		});
		return () => {
			owner.active = false;
			owner.request?.abort();
		};
	}, [
		owner,
	]);
	const closeFn = useCallback(() => {
		if (owner.active && owner.request === undefined)
			setStateFn({
				type: "idle",
			});
	}, [
		owner,
	]);
	const cancelFn = useCallback(() => {
		owner.request?.abort();
	}, [
		owner,
	]);
	const exportFn = useCallback(() => {
		if (
			!owner.active ||
			owner.request !== undefined ||
			!canActFn() ||
			registry.get(StudioProjectAtom(project.projectId)) !== project
		)
			return;
		if (!picker.supported) {
			setStateFn({
				type: "unsupported",
			});
			return;
		}
		const request = new AbortController();
		owner.request = request;
		setStateFn({
			type: "picking",
		});
		// Invoke before entering an Effect or waiting for persistence: the click owns picker activation.
		const selected = picker.pickDirectoryFn();
		void (async () => {
			try {
				const directory = await selected;
				if (directory === undefined) {
					if (owner.active)
						setStateFn({
							type: "idle",
						});
					return;
				}
				if (!owner.active || request.signal.aborted) return;
				const exit = await RendererRuntime.runPromiseExit(
					exportStudioProjectFx({
						project,
						directory,
						signal: request.signal,
						isCurrentFn: () =>
							owner.active &&
							registry.get(StudioProjectAtom(project.projectId)) === project,
						onProgressFn: (progress) => {
							if (owner.active)
								setStateFn({
									type: "running",
									progress,
								});
						},
					}),
				);
				if (!owner.active) return;
				if (Exit.isSuccess(exit)) {
					setStateFn({
						type: "success",
						result: exit.value,
					});
					return;
				}
				const failure = Option.getOrUndefined(readExactCauseFailureFn(exit.cause));
				// A cancelled stream can retain both its AbortError and fiber interrupt.
				// Cleanup failures and defects must still report a failed export.
				if (
					request.signal.aborted &&
					exit.cause.reasons.length > 0 &&
					exit.cause.reasons.every(
						(reason) =>
							Cause.isInterruptReason(reason) ||
							(Cause.isFailReason(reason) &&
								reason.error instanceof DOMException &&
								reason.error.name === "AbortError"),
					)
				) {
					setStateFn({
						type: "cancelled",
					});
					return;
				}
				setStateFn({
					type: "failure",
					message:
						failure instanceof Error
							? failure.message
							: translator.textFn("Couldn’t save your project. Try again."),
				});
			} catch (cause) {
				if (owner.active)
					setStateFn({
						type: "failure",
						message:
							cause instanceof Error
								? cause.message
								: translator.textFn("Couldn’t save your project. Try again."),
					});
			} finally {
				owner.request = undefined;
			}
		})();
	}, [
		owner,
		canActFn,
		registry,
		project,
		picker,
		translator,
	]);
	return {
		state,
		exportFn,
		cancelFn,
		closeFn,
	};
};
