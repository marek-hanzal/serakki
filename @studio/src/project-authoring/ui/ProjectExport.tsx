import { Download, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { DirectorySaveFeedback } from "~studio/browser/ui/DirectorySaveFeedback";
import { useProjectExportController } from "~studio/project-authoring/ui/useProjectExportController";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { Status } from "~/primitive/ui/Status";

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
				title: "Your project, to go.",
				description:
					"Give your project a new home. Pick a folder and we’ll bring everything along.",
			}),
		)
		.with(
			{
				type: "cancelled",
			},
			() => ({
				icon: X,
				title: "Maybe next time.",
				description: "No rush. Your project will be here when you’re ready.",
			}),
		)
		.with(
			{
				type: "failure",
			},
			({ message }) => ({
				icon: TriangleAlert,
				title: "Well, that didn’t work.",
				description: message,
			}),
		)
		.exhaustive();
	return (
		<Scrollable
			as="section"
			data-ui="ProjectExport"
			className="flex h-full min-h-0 flex-col gap-3 p-3"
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
						{state.type === "failure" ? "Try again" : "Export"}
					</PrimaryButton>
				}
			/>
			<DirectorySaveFeedback
				state={state}
				title="Saving your project…"
				successTitle="Exported. Every last bit."
				successDescription="Your project is in the folder you picked, with all its bits and pieces. Take it somewhere new, or hoard backups like a dragon. Your call."
				onCloseFn={controller.closeFn}
				onCancelFn={controller.cancelFn}
			/>
		</Scrollable>
	);
};
