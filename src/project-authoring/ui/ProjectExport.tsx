import { Download, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { DirectorySaveFeedback } from "~/browser/ui/DirectorySaveFeedback";
import { useProjectExportController } from "~/project-authoring/ui/useProjectExportController";
import { Tx } from "~/translation/ui/Tx";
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
				type: P.union("idle", "unsupported", "picking", "running", "success"),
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
			<DirectorySaveFeedback
				state={state}
				title={<Tx label="Saving your project…" />}
				successTitle={<Tx label="Exported. Every last bit." />}
				successDescription={
					<Tx label="Your project is in the folder you picked, with all its bits and pieces. Take it somewhere new, or hoard backups like a dragon. Your call." />
				}
				onCloseFn={controller.closeFn}
				onCancelFn={controller.cancelFn}
			/>
		</section>
	);
};
