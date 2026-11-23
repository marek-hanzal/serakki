import { Effect, Exit } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";

export namespace useRootFatalErrorController {
	export interface Props {
		readonly error: unknown;
		readonly onCloseFn?: () => void;
	}

	export interface Output {
		/** False when the renderer host failed, so no diagnostics action could run. */
		readonly diagnosticsAvailable: boolean;
		readonly openDiagnosticsFn: () => void;
		readonly exportDiagnosticsFn: () => void;
		readonly exportResult: AsyncResult.AsyncResult<boolean, unknown>;
		readonly closeFn: (() => void) | undefined;
	}
}

/** Keeps Close usable even when renderer host acquisition failed; diagnostics actions need the host. */
export const useRootFatalErrorController = ({
	error,
	onCloseFn,
}: useRootFatalErrorController.Props): useRootFatalErrorController.Output => {
	// Close is terminal for this mount; callback/error replacement cannot reopen admission.
	// The accepted native request also survives replacement and owns its own settlement.
	const admission = useRef<{
		mounted: boolean;
		closed: boolean;
		request: Promise<Exit.Exit<unknown, unknown>> | undefined;
	}>({
		mounted: false,
		closed: false,
		request: undefined,
	});
	const [exportResult, setExportResultFn] = useState<AsyncResult.AsyncResult<boolean, unknown>>(
		AsyncResult.initial(),
	);
	// Diagnostics must not throw back into the boundary they are trying to report.
	const recordFn = ({
		level,
		message,
		value,
		prefix,
		unrecordedMessage,
	}: {
		readonly level: "fatal" | "error";
		readonly message: string;
		readonly value: unknown;
		readonly prefix: string;
		readonly unrecordedMessage: string;
	}) => {
		const exit = RendererRuntime.runSyncExit(
			Effect.flatMap(ApplicationDiagnostics, (diagnostics) =>
				diagnostics.writeApplicationLogFx({
					level,
					message,
					body: formatApplicationDiagnosticTextFn({
						value,
						prefix,
					}),
				}),
			),
		);
		if (Exit.isFailure(exit)) console.error(unrecordedMessage);
	};
	const diagnosticsAvailable = Exit.isSuccess(RendererRuntime.runSyncExit(DiagnosticsFiles));

	useLayoutEffect(() => {
		admission.current.mounted = true;
		return () => {
			admission.current.mounted = false;
		};
	}, []);
	useEffect(() => {
		console.error("Serakki renderer entered the fatal lifecycle boundary.");
		recordFn({
			level: "fatal",
			message: "Renderer entered the fatal boundary",
			value: error,
			prefix: "Boundary: renderer root",
			unrecordedMessage: "Serakki could not record the fatal error.",
		});
	}, [
		error,
	]);

	const openDiagnosticsFn = () => {
		if (admission.current.closed || admission.current.request !== undefined) return;
		const request = RendererRuntime.runPromiseExit(
			Effect.flatMap(DiagnosticsFiles, (files) => files.openDirectoryFx),
		);
		admission.current.request = request;
		void request.then((exit) => {
			admission.current.request = undefined;
			if (Exit.isFailure(exit)) {
				console.error("Serakki could not open diagnostics.");
				// Late evidence still belongs to the native writer's path masking, never renderer console.
				recordFn({
					level: "error",
					message: "Could not open diagnostics",
					value: exit.cause,
					prefix: "Boundary: renderer diagnostics",
					unrecordedMessage: "Serakki could not record the diagnostics failure.",
				});
			}
		});
	};
	const exportDiagnosticsFn = () => {
		if (admission.current.closed || admission.current.request !== undefined) return;
		setExportResultFn(AsyncResult.initial(true));
		const request = RendererRuntime.runPromiseExit(
			Effect.flatMap(DiagnosticsFiles, (files) => files.exportFx),
		);
		admission.current.request = request;
		void request.then((exit) => {
			admission.current.request = undefined;
			// The accepted export belongs to this mount, even if its fatal error changes.
			if (admission.current.mounted && !admission.current.closed)
				setExportResultFn(AsyncResult.fromExit(exit));
			if (Exit.isFailure(exit)) {
				console.error("Serakki could not export diagnostics.");
				recordFn({
					level: "error",
					message: "Could not export diagnostics",
					value: exit.cause,
					prefix: "Boundary: renderer diagnostics export",
					unrecordedMessage: "Serakki could not record the diagnostics failure.",
				});
			}
		});
	};
	const closeFn =
		onCloseFn === undefined
			? undefined
			: () => {
					if (admission.current.closed) return;
					admission.current.closed = true;
					onCloseFn();
				};
	return {
		diagnosticsAvailable,
		openDiagnosticsFn,
		exportDiagnosticsFn,
		exportResult,
		closeFn,
	};
};
