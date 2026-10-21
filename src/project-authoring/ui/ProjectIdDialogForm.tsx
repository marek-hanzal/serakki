import { FilePlus2, Pencil, X } from "lucide-react";

import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useProjectIdDialogFormController } from "~/project-authoring/ui/useProjectIdDialogFormController";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Overlay } from "~/ui/ui/Overlay";

interface ProjectIdDialogFormProps extends useProjectIdDialogFormController.Props {}

export const ProjectIdDialogForm = (props: ProjectIdDialogFormProps) => {
	const { error, mode, pending } = props;
	const translator = useTranslator();
	const controller = useProjectIdDialogFormController(props);
	const creating = mode === "create";
	const ActionIcon = creating ? FilePlus2 : Pencil;
	return (
		<Overlay onCloseFn={controller.cancelFn}>
			<form
				ref={controller.formRef}
				className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
				data-ui={
					creating ? "StudioProjectCreateDialog" : "StudioProjectIdentityRenameDialog"
				}
				onSubmit={controller.submitFn}
			>
				<h2 className="text-lg font-semibold">
					<Tx label={creating ? "Create project" : "Rename project ID"} />
				</h2>
				<div className="mt-2">
					<Mx label={creating ? "Create project help" : "Rename project ID help"} />
				</div>
				<div className="mt-4">
					<StudioTextControl
						error={controller.fieldError}
						label={translator.textFn("Project ID")}
						name="projectId"
						onChangeFn={controller.changeProjectIdFn}
						placeholder={creating ? translator.textFn("Project ID example") : undefined}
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
						<Tx label="Cancel" />
					</LinkButton>
					<PrimaryButton
						data-action={creating ? "create project" : "rename project"}
						className="gap-1.5"
						disabled={pending}
						cursorIntent={pending ? "progress" : undefined}
						type="submit"
					>
						<ActionIcon className="size-4" />
						<Tx label={creating ? "Create project" : "Rename project"} />
					</PrimaryButton>
				</div>
			</form>
		</Overlay>
	);
};
