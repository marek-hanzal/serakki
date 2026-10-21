import * as AsyncResult from "effect/reactivity/AsyncResult";
import { FileArchive, FolderOpen, LoaderCircle } from "lucide-react";
import { useRootFatalErrorController } from "~/application-shell/ui/useRootFatalErrorController";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { FailureScreen } from "~/ui/ui/FailureScreen";

interface RootFatalErrorViewProps extends useRootFatalErrorController.Props {}

/** Renders and closes the application from the unrecoverable renderer boundary. */
export const RootFatalErrorView = ({ error, onCloseFn }: RootFatalErrorViewProps) => {
	const controller = useRootFatalErrorController({
		error,
		onCloseFn,
	});
	return (
		<FailureScreen
			dataUi="RootFatalErrorPage"
			panelDataUi="RootFatalErrorPanel"
			title="Serakki needs to close"
			description="An unexpected error stopped this session. Close Serakki and start it again to continue."
			action={
				<div className="grid justify-items-center gap-4 pt-3">
					<div className="flex flex-wrap justify-center gap-3">
						{controller.canExportDiagnostics ? (
							<PrimaryButton
								data-action="export diagnostics"
								className="gap-2"
								disabled={controller.exportResult.waiting}
								onClick={controller.exportDiagnosticsFn}
							>
								{controller.exportResult.waiting ? (
									<LoaderCircle className="size-4 animate-spin" />
								) : (
									<FileArchive className="size-4" />
								)}
								Export diagnostics
							</PrimaryButton>
						) : null}
						{controller.closeFn === undefined ? null : (
							<PrimaryButton
								data-action="close serakki"
								onClick={controller.closeFn}
							>
								Close Serakki
							</PrimaryButton>
						)}
					</div>
					{controller.canOpenDiagnostics ? (
						<LinkButton
							data-action="open diagnostics folder"
							className="inline-flex items-center gap-2"
							onClick={controller.openDiagnosticsFn}
						>
							<FolderOpen className="size-4" />
							Open diagnostics
						</LinkButton>
					) : null}
					{AsyncResult.isFailure(controller.exportResult) ? (
						<p className="text-sm text-muted">
							Could not export diagnostics. Try again.
						</p>
					) : null}
				</div>
			}
		/>
	);
};
