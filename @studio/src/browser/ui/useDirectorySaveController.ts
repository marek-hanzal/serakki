import { Cause, Exit, Option, type Effect } from "effect";
import { useLayoutEffect, useMemo, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { saveDirectoryFx } from "~studio/browser/fx/saveDirectoryFx";
import { useDirectoryPicker } from "./useDirectoryPicker";

export namespace useDirectorySaveController {
	export type State =
		| {
				readonly type: "idle" | "unsupported" | "picking" | "cancelled";
		  }
		| {
				readonly type: "running";
				readonly progress: saveDirectoryFx.Progress;
		  }
		| {
				readonly type: "success";
		  }
		| {
				readonly type: "failure";
				readonly message: string;
		  };
	export interface Request {
		readonly directory: FileSystemDirectoryHandle;
		readonly signal: AbortSignal;
		readonly onProgressFn: (progress: saveDirectoryFx.Progress) => void;
	}
	export interface Props<Requirements> {
		readonly identity: unknown;
		readonly canStartFn: () => boolean;
		readonly saveFx: (request: Request) => Effect.Effect<void, unknown, Requirements>;
		readonly failureMessage: string;
	}
	export interface Output {
		readonly state: State;
		readonly saveFn: () => void;
		readonly cancelFn: () => void;
		readonly closeFn: () => void;
		readonly pendingFn: () => boolean;
	}
}

/** One click owns picker activation, streams and cleanup until settlement or retirement. */
export const useDirectorySaveController = <Requirements>({
	identity,
	canStartFn,
	saveFx,
	failureMessage,
}: useDirectorySaveController.Props<Requirements>): useDirectorySaveController.Output => {
	const picker = useDirectoryPicker();
	const [state, setStateFn] = useState<useDirectorySaveController.State>({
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
			identity,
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
	return {
		state,
		pendingFn: () => owner.request !== undefined,
		cancelFn: () => owner.request?.abort(),
		closeFn: () => {
			if (owner.active && owner.request === undefined)
				setStateFn({
					type: "idle",
				});
		},
		saveFn: () => {
			if (!owner.active || owner.request !== undefined || !canStartFn()) return;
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
			// The originating click must reach the browser before entering any async operation.
			const selected = picker.pickDirectoryFn();
			void (async () => {
				try {
					const directory = await selected;
					if (!owner.active || request.signal.aborted) return;
					if (directory === undefined) {
						setStateFn({
							type: "idle",
						});
						return;
					}
					const exit = await RendererRuntime.runPromiseExit(
						saveFx({
							directory,
							signal: request.signal,
							onProgressFn: (progress) => {
								if (owner.active)
									setStateFn({
										type: "running",
										progress,
									});
							},
						}),
					);
					const cancelled =
						Exit.isFailure(exit) &&
						request.signal.aborted &&
						exit.cause.reasons.length > 0 &&
						exit.cause.reasons.every(
							(reason) =>
								Cause.isInterruptReason(reason) ||
								(Cause.isFailReason(reason) &&
									reason.error instanceof DOMException &&
									reason.error.name === "AbortError"),
						);
					// Local retry owns recovery, but even a retired save must retain cleanup diagnostics.
					if (Exit.isFailure(exit) && !cancelled)
						console.error("Directory save failed.", exit.cause);
					if (!owner.active) return;
					if (Exit.isSuccess(exit)) {
						setStateFn({
							type: "success",
						});
						return;
					}
					// biome-ignore lint/plugin/review-if-heavy-block: Directory selection, owner lifetime and exit settlement are independent checks. Log non-cancellation cleanup failures before discarding retired UI updates.
					if (cancelled) {
						setStateFn({
							type: "cancelled",
						});
						return;
					}
					const failure = Option.getOrUndefined(readExactCauseFailureFn(exit.cause));
					setStateFn({
						type: "failure",
						message: failure instanceof Error ? failure.message : failureMessage,
					});
				} catch (cause) {
					console.error("Directory save failed.", cause);
					if (owner.active)
						setStateFn({
							type: "failure",
							message: cause instanceof Error ? cause.message : failureMessage,
						});
				} finally {
					owner.request = undefined;
				}
			})();
		},
	};
};
