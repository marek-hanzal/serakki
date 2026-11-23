import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Markdown } from "~/primitive/ui/Markdown";
import { FilePlus2, X } from "lucide-react";

import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useProjectIdDialogFormController } from "~studio/project-authoring/ui/useProjectIdDialogFormController";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Overlay } from "~studio/studio-control/ui/Overlay";

interface ProjectIdDialogFormProps extends useProjectIdDialogFormController.Props {}

export const ProjectIdDialogForm = (props: ProjectIdDialogFormProps) => {
	const { error, pending } = props;
	const controller = useProjectIdDialogFormController(props);
	return (
		<Overlay onCloseFn={controller.cancelFn}>
			<form
				ref={controller.formRef}
				className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
				data-ui="StudioProjectCreateDialog"
				onSubmit={controller.submitFn}
			>
				<h2 className="text-lg font-semibold">Create project</h2>
				<div className="mt-2">
					<Markdown>
						{
							"Choose the **Project ID** used by builds and saved games.\n\nExample: `my-fantasy-game`. Changing it later creates a different game for existing saves.\n"
						}
					</Markdown>
				</div>
				<div className="mt-4">
					<StudioTextControl
						error={controller.fieldError}
						label="Project ID"
						name="projectId"
						onChangeFn={controller.changeProjectIdFn}
						placeholder="project:example"
						value={controller.projectId}
					/>
				</div>
				{error === undefined || controller.projectIdCollisionError !== undefined ? null : (
					<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
						{error instanceof Error ? error.message : String(error)}
					</p>
				)}
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="cancel project creation"
						className="inline-flex items-center gap-1.5"
						disabled={pending}
						onClick={controller.cancelFn}
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
					<PrimaryButton
						data-action="create project"
						className="gap-1.5"
						disabled={pending}
						cursorIntent={pending ? "progress" : undefined}
						type="submit"
					>
						<FilePlus2 className="size-4" />
						Create project
					</PrimaryButton>
				</div>
			</form>
		</Overlay>
	);
};
