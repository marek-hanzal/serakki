import { RefreshCw } from "lucide-react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioProjectRefreshController } from "~/authoring-session/ui/useStudioProjectRefreshController";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Button } from "~/ui/ui/Button";
import { Tooltip } from "~/ui/ui/Tooltip";
import { Tx } from "~/translation/ui/Tx";

const ProjectConflictRecovery = () => {
	const project = useStudioProject();
	const refresh = useStudioProjectRefreshController({
		projectId: project.projectId,
		blocked: false,
	});
	return (
		<>
			<div className="min-w-0 flex-1">
				<Tx label="The project changed. Refresh and try again." />
				{refresh.error === undefined ? null : <p className="mt-2">{refresh.tooltip}</p>}
			</div>
			<Tooltip content={refresh.tooltip}>
				<Button
					data-action="refresh project"
					type="button"
					data-ui="StudioConflictRefresh"
					className="size-9 min-h-0 shrink-0 p-0 shadow-none"
					disabled={refresh.disabled}
					cursorIntent={refresh.pending ? "progress" : undefined}
					onClick={refresh.refreshFn}
				>
					<RefreshCw className="size-5" />
				</Button>
			</Tooltip>
		</>
	);
};

/** Keeps repository diagnostics in logs and offers the canonical hard Refresh for stale drafts. */
export const StudioFormError = ({ error }: { readonly error: unknown }) => {
	if (error === undefined) return null;
	return (
		<div
			data-ui="StudioFormError"
			className="flex items-center gap-3 rounded-lg border border-error-border bg-error-surface px-4 py-3 text-sm text-error-foreground"
		>
			{error instanceof ProjectRepositoryError && error.reason === "revision-conflict" ? (
				<ProjectConflictRecovery />
			) : (
				<p>{error instanceof Error ? error.message : String(error)}</p>
			)}
		</div>
	);
};
