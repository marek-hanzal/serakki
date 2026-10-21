import { Tx } from "~/translation/ui/Tx";
import { Mx } from "~/translation/ui/Mx";
import { LoaderCircle, Trash2, X } from "lucide-react";

import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { ProjectOwnershipSchema } from "~/project-authoring/schema/ProjectOwnershipSchema";
import { DangerButton } from "~/ui/ui/DangerButton";
import { LinkButton } from "~/ui/ui/LinkButton";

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
}: ProjectDeleteDialogProps) => (
	<div className="fixed inset-0 z-[100] grid place-items-center bg-overlay/95 p-[var(--ak-viewport-padding)]">
		<div
			className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
			data-project-ownership={ownership}
			data-ui="StudioProjectDeleteDialog"
		>
			<h2 className="text-lg font-semibold">
				<Tx label="Remove project?" />
			</h2>
			<p className="mt-2 font-semibold text-foreground">{project.title}</p>
			<div className="mt-2 text-sm leading-6 text-muted">
				<Mx
					label={
						ownership === "managed"
							? "Remove managed project help"
							: "Remove folder project help"
					}
				/>
			</div>
			<p className="mt-2 text-xs text-subtle">
				<Tx label="Project ID" />: {project.projectId}
			</p>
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
					<Tx label="Cancel" />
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
					<Tx label="Remove project" />
				</DangerButton>
			</div>
		</div>
	</div>
);
