import { Exit } from "effect";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { openDiagnosticDirectoryFx } from "~/application-diagnostics/fx/openDiagnosticDirectoryFx";
import { writeApplicationLogFx } from "~/application-diagnostics/fx/writeApplicationLogFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

export namespace useRootFatalErrorController {
	export interface Props {
		readonly error: unknown;
		readonly onCloseFn?: () => void;
	}

	export interface Output {
		readonly canOpenDiagnostics: boolean;
		readonly openDiagnosticsFn: () => void;
		readonly closeFn: (() => void) | undefined;
	}
}

/** Keeps the final recovery controls usable even when renderer host acquisition failed. */
export const useRootFatalErrorController = ({
	error,
	onCloseFn,
}: useRootFatalErrorController.Props): useRootFatalErrorController.Output => {
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			error,
			onCloseFn,
		],
	);
	// Close is terminal for this mount; callback/error replacement cannot reopen admission.
	// The accepted native request also survives replacement and owns its own settlement.
	const admission = useRef<{
		closed: boolean;
		request: Promise<Exit.Exit<void, unknown>> | undefined;
	}>({
		closed: false,
		request: undefined,
	});
	const files = RendererRuntime.runSyncExit(DiagnosticsFiles);
	const canOpenDiagnostics = Exit.isSuccess(files) && files.value.openDirectoryFx !== undefined;

	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useEffect(() => {
		console.error("Serakki renderer entered the fatal lifecycle boundary.");
		const exit = RendererRuntime.runSyncExit(
			writeApplicationLogFx({
				level: "fatal",
				message: "Renderer entered the fatal boundary",
				body: formatApplicationDiagnosticTextFn({
					value: error,
					prefix: "Boundary: renderer root",
				}),
			}),
		);
		// Diagnostics must not throw back into the boundary they are trying to report.
		if (Exit.isFailure(exit)) console.error("Serakki could not record the fatal error.");
	}, [
		error,
	]);

	const openDiagnosticsFn = () => {
		if (
			!owner.active ||
			admission.current.closed ||
			!canOpenDiagnostics ||
			admission.current.request !== undefined
		)
			return;
		const request = RendererRuntime.runPromiseExit(openDiagnosticDirectoryFx());
		admission.current.request = request;
		void request.then((exit) => {
			admission.current.request = undefined;
			if (Exit.isFailure(exit)) {
				console.error("Serakki could not open diagnostics.");
				// Late evidence still belongs to the native writer's path masking, never renderer console.
				const recorded = RendererRuntime.runSyncExit(
					writeApplicationLogFx({
						level: "error",
						message: "Could not open diagnostics",
						body: formatApplicationDiagnosticTextFn({
							value: exit.cause,
							prefix: "Boundary: renderer diagnostics",
						}),
					}),
				);
				if (Exit.isFailure(recorded))
					console.error("Serakki could not record the diagnostics failure.");
			}
		});
	};
	const closeFn =
		onCloseFn === undefined
			? undefined
			: () => {
					if (!owner.active || admission.current.closed) return;
					admission.current.closed = true;
					onCloseFn();
				};
	return {
		canOpenDiagnostics,
		openDiagnosticsFn,
		closeFn,
	};
};
