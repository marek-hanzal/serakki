import { Check, Download, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { BrowserDirectoryPickerUnsupportedDialog } from "~/browser/ui/BrowserDirectoryPickerUnsupportedDialog";
import { useProjectExportController } from "~/project-authoring/ui/useProjectExportController";
import { Tx } from "~/translation/ui/Tx";
import { Button } from "~/ui/ui/Button";
import { Overlay } from "~/ui/ui/Overlay";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";

export const ProjectExport = () => {
	const project = useStudioProject();
	const controller = useProjectExportController({
		project,
	});
	const state = controller.state;
	const pending = state.type === "picking" || state.type === "running";
	const status = match(state)
		.with(
			{
				type: P.union("idle", "unsupported", "picking", "running"),
			},
			() => ({
				icon: Download,
				title: <Tx label="Your project, to go." />,
				description: (
					<Tx label="Give your project a new home. Pick a folder and we’ll bring everything along." />
				),
			}),
		)
		.with(
			{
				type: "success",
			},
			({ result }) => ({
				icon: Check,
				title: <Tx label="All yours!" />,
				description: <span className="break-all font-mono">{result.directory}</span>,
			}),
		)
		.with(
			{
				type: "cancelled",
			},
			() => ({
				icon: X,
				title: <Tx label="Maybe next time." />,
				description: <Tx label="No rush. Your project will be here when you’re ready." />,
			}),
		)
		.with(
			{
				type: "failure",
			},
			({ message }) => ({
				icon: TriangleAlert,
				title: <Tx label="Well, that didn’t work." />,
				description: message,
			}),
		)
		.exhaustive();
	return (
		<section
			data-ui="ProjectExport"
			className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3"
		>
			<Status
				dataUi="ProjectExportStatus"
				variant="flat"
				size="large"
				icon={status.icon}
				title={status.title}
				description={status.description}
				action={
					<PrimaryButton
						data-action={
							state.type === "failure"
								? "retry project export"
								: "export studio project"
						}
						className="gap-2"
						disabled={pending}
						onClick={controller.exportFn}
					>
						{pending ? (
							<LoaderCircle className="size-4 animate-spin" />
						) : (
							<Download className="size-4" />
						)}
						<Tx label={state.type === "failure" ? "Try again" : "Export"} />
					</PrimaryButton>
				}
			/>
			{state.type === "unsupported" ? (
				<BrowserDirectoryPickerUnsupportedDialog onCloseFn={controller.closeFn} />
			) : null}
			{state.type === "running" ? (
				<Overlay onCloseFn={controller.cancelFn}>
					<div
						data-ui="ProjectExportProgress"
						className="w-[32rem] rounded-2xl border border-line-strong bg-modal p-6 shadow-2xl"
					>
						<h2 className="flex items-center gap-2 text-lg font-semibold">
							<LoaderCircle className="size-5 animate-spin" />
							<Tx label="Saving your project…" />
						</h2>
						{state.progress.total === 0 ? null : (
							<>
								<progress
									className="mt-4 h-2 w-full accent-primary"
									max={state.progress.total}
									value={state.progress.completed}
								/>
								<p className="mt-2 text-sm">
									{state.progress.completed} / {state.progress.total}
								</p>
							</>
						)}
						<p className="mt-2 min-h-5 truncate font-mono text-xs text-muted">
							{state.progress.file}
						</p>
						<div className="mt-6 flex justify-end">
							<Button
								data-action="cancel project export"
								onClick={controller.cancelFn}
							>
								<Tx label="Cancel" />
							</Button>
						</div>
					</div>
				</Overlay>
			) : null}
		</section>
	);
};
