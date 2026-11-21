import { Exit } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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
		readonly canExportDiagnostics: boolean;
		readonly exportDiagnosticsFn: () => void;
		readonly exportResult: AsyncResult.AsyncResult<boolean, unknown>;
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
			writeApplicationLogFx({
				level,
				message,
				body: formatApplicationDiagnosticTextFn({
					value,
					prefix,
				}),
			}),
		);
		if (Exit.isFailure(exit)) console.error(unrecordedMessage);
	};
	const files = RendererRuntime.runSyncExit(DiagnosticsFiles);
	const canOpenDiagnostics = Exit.isSuccess(files) && files.value.openDirectoryFx !== undefined;
	const exportFx = Exit.isSuccess(files) ? files.value.exportFx : undefined;

	useLayoutEffect(() => {
		owner.active = true;
		admission.current.mounted = true;
		return () => {
			owner.active = false;
			admission.current.mounted = false;
		};
	}, [
		owner,
	]);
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
		if (
			!owner.active ||
			admission.current.closed ||
			exportFx === undefined ||
			admission.current.request !== undefined
		)
			return;
		setExportResultFn(AsyncResult.initial(true));
		const request = RendererRuntime.runPromiseExit(exportFx);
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
					if (!owner.active || admission.current.closed) return;
					admission.current.closed = true;
					onCloseFn();
				};
	return {
		canOpenDiagnostics,
		openDiagnosticsFn,
		canExportDiagnostics: exportFx !== undefined,
		exportDiagnosticsFn,
		exportResult,
		closeFn,
	};
};
