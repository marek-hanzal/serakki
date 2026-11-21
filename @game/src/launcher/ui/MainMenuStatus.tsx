import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { isMatching, match } from "ts-pattern";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { useGames } from "~/game-selector/ui/useGames";
import type { useMainMenuNavigationController } from "~/launcher/ui/useMainMenuNavigationController";

interface MainMenuStatusProps {
	readonly navigation: useMainMenuNavigationController.Output;
}

/** Owns the launcher footer: version, diagnostics export and the one current failure or Exit line. */
export const MainMenuStatus = ({ navigation }: MainMenuStatusProps) => {
	const { translate } = useGameTranslation();
	const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
	const canExportDiagnostics =
		AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canExport;
	const { state: catalogState } = useGames();
	const diagnosticsExportState = useAtomValue(ExportDiagnosticsAtom);
	if (
		isMatching(
			{
				kind: "fatal",
			},
			diagnosticsExportState,
		)
	)
		throw diagnosticsExportState.cause;

	return (
		<>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/70 px-4 pt-5">
				<p
					className="text-xs text-subtle"
					data-ui="SerakkiAppVersion"
				>
					v{SerakkiAppVersion}
				</p>
				{canExportDiagnostics ? (
					<button
						data-action="export diagnostics"
						type="button"
						className="inline-flex cursor-pointer items-center gap-2 text-xs font-normal text-muted underline-offset-4 transition-colors hover:text-accent hover:underline disabled:cursor-progress disabled:opacity-70"
						data-ui="ExportDiagnostics"
						disabled={diagnosticsExportState.kind === "pending" || navigation.blocked}
						onClick={navigation.requestDiagnosticsExportFn}
					>
						{translate("Export diagnostics")}
					</button>
				) : null}
			</div>
			{navigation.error === undefined ? null : (
				<p
					data-ui="MainMenuNavigationError"
					className="text-center text-sm text-danger"
				>
					{translate("Navigation failed:")} {translate(navigation.error)}
				</p>
			)}
			{match({
				catalogState,
				exitState: navigation.exitState,
				diagnosticsExportState,
			})
				.with(
					{
						catalogState: {
							type: "failed",
						},
					},
					({ catalogState }) => (
						<p className="text-center text-sm text-danger">
							{translate("Catalog failed:")} {String(catalogState.error)}
						</p>
					),
				)
				.with(
					{
						exitState: {
							kind: "error",
						},
					},
					({ exitState }) => (
						<p className="text-center text-sm text-danger">
							{translate("Exit failed:")} {String(exitState.error)}
						</p>
					),
				)
				.with(
					{
						diagnosticsExportState: {
							kind: "error",
						},
					},
					({ diagnosticsExportState }) => (
						<p className="text-center text-sm text-danger">
							{translate("Export failed:")} {String(diagnosticsExportState.error)}
						</p>
					),
				)
				.with(
					{
						exitState: {
							kind: "requested",
						},
					},
					() => (
						<p className="text-center text-sm text-muted">
							{translate("Exit requested.")}
						</p>
					),
				)
				.otherwise(() => null)}
		</>
	);
};
