import { useRootFatalErrorController } from "~/application-shell/ui/useRootFatalErrorController";
import { Button, DangerButton } from "~/ui/ui/Button";
import { Canvas } from "~/ui/ui/Canvas";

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
				<section
					className="grid w-full max-w-lg gap-4 rounded-2xl border border-danger/35 bg-surface p-[var(--ak-panel-padding)] text-center shadow-2xl"
					data-ui="RootFatalErrorPanel"
				>
					<h1 className="text-xl font-semibold text-danger">Something critical failed</h1>
					<p className="text-sm text-muted">
						Serakki cannot continue this session. Close the application and start the
						game again.
					</p>
					<div className="flex flex-wrap justify-center gap-3">
						{controller.canOpenDiagnostics ? (
							<Button
								data-action="open diagnostics folder"
								onClick={controller.openDiagnosticsFn}
							>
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
				</section>
			</main>
		</Canvas>
	);
};
