import * as AsyncResult from "effect/reactivity/AsyncResult";
import { FileArchive, FolderOpen, LoaderCircle, OctagonAlert } from "lucide-react";

import { useRootFatalErrorController } from "~/application-shell/ui/useRootFatalErrorController";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Canvas } from "~/ui/ui/Canvas";
import { Status } from "~/ui/ui/Status";

interface RootFatalErrorViewProps extends useRootFatalErrorController.Props {}

/** Renders and closes the application from the unrecoverable renderer boundary. */
export const RootFatalErrorView = ({ error, onCloseFn }: RootFatalErrorViewProps) => {
	const controller = useRootFatalErrorController({
		error,
		onCloseFn,
	});

	return (
		<Canvas>
			<main
				className="grid h-full w-full place-items-center p-[var(--ak-viewport-padding)]"
				data-ui="RootFatalErrorPage"
			>
				<div className="w-full max-w-xl">
					<Status
						dataUi="RootFatalErrorPanel"
						icon={OctagonAlert}
						iconTone="danger"
						size="large"
						title="Serakki needs to close"
						description="An unexpected error stopped this session. Close Serakki and start it again to continue."
						action={
							<div className="grid gap-6 pt-3">
								<div className="flex justify-center gap-3">
									{controller.canOpenDiagnostics ? (
										<Button
											data-action="open diagnostics folder"
											className="gap-2"
											onClick={controller.openDiagnosticsFn}
										>
											<FolderOpen className="size-4" />
											Open diagnostics
										</Button>
									) : null}
									{controller.closeFn === undefined ? null : (
										<DangerButton
											data-action="close serakki"
											onClick={controller.closeFn}
										>
											Close Serakki
										</DangerButton>
									)}
								</div>
								{controller.canExportDiagnostics ? (
									<div className="grid justify-items-center gap-3 border-t border-line pt-5">
										<p className="text-xs text-muted">
											Save a diagnostic ZIP to help investigate this error.
										</p>
										<button
											type="button"
											data-action="export diagnostics"
											className="inline-flex cursor-pointer items-center justify-center gap-2 text-xs text-foreground underline-offset-4 hover:text-accent hover:underline disabled:cursor-progress disabled:opacity-70"
											disabled={controller.exportResult.waiting}
											onClick={controller.exportDiagnosticsFn}
										>
											{controller.exportResult.waiting ? (
												<LoaderCircle className="size-4 animate-spin" />
											) : (
												<FileArchive className="size-4" />
											)}
											Export diagnostics
										</button>
									</div>
								) : null}
								{AsyncResult.isFailure(controller.exportResult) ? (
									<p className="text-sm text-danger">
										Could not export diagnostics. Try again.
									</p>
								) : null}
							</div>
						}
					/>
				</div>
			</main>
		</Canvas>
	);
};
