import { FolderOutput } from "lucide-react";

import { useProjectSourceExportController } from "~/project-authoring/ui/useProjectSourceExportController";
import { Tx } from "~/translation/ui/Tx";
import { LinkButton } from "~/ui/ui/LinkButton";

interface ProjectSourceExportProps extends useProjectSourceExportController.Props {}

/** Renders portable source export separately from Studio Build artifact publication. */
export const ProjectSourceExport = (props: ProjectSourceExportProps) => {
	const controller = useProjectSourceExportController(props);
	if (!controller.available) return null;
	return (
		<div className="grid max-w-sm justify-items-end gap-1">
			<LinkButton
				data-action="export project"
				className="inline-flex items-center gap-1.5 text-sm"
				data-ui="StudioProjectExport"
				disabled={controller.pending}
				cursorIntent={controller.pending ? "progress" : undefined}
				onClick={controller.exportSourceFn}
			>
				<FolderOutput className="size-4" />
				<Tx label="Export" />
			</LinkButton>
			{controller.error === undefined ? null : (
				<p
					className="max-w-full text-right text-xs text-danger"
					data-ui="StudioProjectExportError"
				>
					{controller.error.message}
				</p>
			)}
		</div>
	);
};
