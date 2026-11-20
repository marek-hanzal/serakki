import { createPortal } from "react-dom";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Markdown } from "~/primitive/ui/Markdown";

import { LoaderCircle, Trash2, X } from "lucide-react";

import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import type { ProjectOwnershipSchema } from "~studio/project-authoring/schema/ProjectOwnershipSchema";
import { DangerButton } from "~/primitive/ui/DangerButton";
import { LinkButton } from "~/primitive/ui/LinkButton";

interface ProjectDeleteDialogProps {
	readonly error?: unknown;
	readonly ownership: ProjectOwnershipSchema.Type;
	readonly pending: boolean;
	readonly project: ProjectDescriptorSchema.Type;
	readonly onCancelFn: () => void;
	readonly onConfirmFn: () => void;
}

/** Explains managed deletion and external-folder unregistration before repository mutation. */
export const ProjectDeleteDialog = ({
	error,
	ownership,
	pending,
	project,
	onCancelFn,
	onConfirmFn,
}: ProjectDeleteDialogProps) =>
	createPortal(
		<div
			className={`fixed inset-0 z-[100] grid place-items-center ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)]`}
		>
			<div
				className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
				data-project-ownership={ownership}
				data-ui="StudioProjectDeleteDialog"
			>
				<h2 className="text-lg font-semibold">Remove project?</h2>
				<p className="mt-2 font-semibold text-foreground">{project.title}</p>
				<div className="mt-2 text-sm leading-6 text-muted">
					<Markdown>
						{ownership === "managed"
							? "Permanently deletes this project and **all of its files**.\n\nExport a copy first if you may want it back.\n"
							: "Removes the project from Recents.\n\n**Its folder and files stay on disk.** You can open it again later.\n"}
					</Markdown>
				</div>
				<p className="mt-2 text-xs text-subtle">Project ID: {project.projectId}</p>
				{error === undefined ? null : (
					<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
						{error instanceof Error ? error.message : String(error)}
					</p>
				)}
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="cancel project deletion"
						className="inline-flex items-center gap-1.5"
						disabled={pending}
						onClick={onCancelFn}
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
					<DangerButton
						data-action="confirm project deletion"
						className="gap-1.5"
						disabled={pending}
						cursorIntent={pending ? "progress" : undefined}
						data-ui="StudioProjectDeleteConfirm"
						onClick={onConfirmFn}
					>
						{pending ? (
							<LoaderCircle className="size-4 animate-spin" />
						) : (
							<Trash2 className="size-4" />
						)}
						Remove project
					</DangerButton>
				</div>
			</div>
		</div>,
		document.body,
	);
