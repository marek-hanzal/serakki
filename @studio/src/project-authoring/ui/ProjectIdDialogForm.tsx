import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Markdown } from "~/primitive/ui/Markdown";
import { FilePlus2, Pencil, X } from "lucide-react";

import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useProjectIdDialogFormController } from "~studio/project-authoring/ui/useProjectIdDialogFormController";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Overlay } from "~studio/studio-control/ui/Overlay";

interface ProjectIdDialogFormProps extends useProjectIdDialogFormController.Props {}

export const ProjectIdDialogForm = (props: ProjectIdDialogFormProps) => {
	const { error, mode, pending } = props;
	const controller = useProjectIdDialogFormController(props);
	const creating = mode === "create";
	const ActionIcon = creating ? FilePlus2 : Pencil;
	return (
		<Overlay onCloseFn={controller.cancelFn}>
			<form
				ref={controller.formRef}
				className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
				data-ui={
					creating ? "StudioProjectCreateDialog" : "StudioProjectIdentityRenameDialog"
				}
				onSubmit={controller.submitFn}
			>
				<h2 className="text-lg font-semibold">
					{creating ? "Create project" : "Rename project ID"}
				</h2>
				<div className="mt-2">
					<Markdown>
						{creating
							? "Choose the **Project ID** used by builds and saved games.\n\nExample: `my-fantasy-game`. Renaming it later creates a different game for existing saves.\n"
							: "Changes the name used by saved games.\n\nExisting saves will see this as a different game. Project content and build settings stay unchanged.\n"}
					</Markdown>
				</div>
				<div className="mt-4">
					<StudioTextControl
						error={controller.fieldError}
						label="Project ID"
						name="projectId"
						onChangeFn={controller.changeProjectIdFn}
						placeholder={creating ? "project:example" : undefined}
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
						data-action="cancel project identity change"
						className="inline-flex items-center gap-1.5"
						disabled={pending}
						onClick={controller.cancelFn}
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
					<PrimaryButton
						data-action={creating ? "create project" : "rename project"}
						className="gap-1.5"
						disabled={pending}
						cursorIntent={pending ? "progress" : undefined}
						type="submit"
					>
						<ActionIcon className="size-4" />
						{creating ? "Create project" : "Rename project"}
					</PrimaryButton>
				</div>
			</form>
		</Overlay>
	);
};
