import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

export namespace canSubmitItemDetailLineFn {
	export interface Props {
		readonly detail: GameViewSchema.Detail;
		readonly executionUid: IdSchema.Type;
		readonly defaultOnly?: boolean;
		readonly jobId?: IdSchema.Type;
	}
}

/** Checks projected membership after the caller validates its live watch; the Worker owns admission. */
export const canSubmitItemDetailLineFn = ({
	detail,
	executionUid,
	defaultOnly,
	jobId,
}: canSubmitItemDetailLineFn.Props): boolean => {
	if (defaultOnly && detail.defaultExecutionUid !== executionUid) return false;
	if (
		jobId !== undefined &&
		detail.detachedJobs.some(
			(job) => job.jobId === jobId && job.executionUid === executionUid && job.canCancel,
		)
	)
		return true;
	const line = detail.lines.find((line) => line.executionUid === executionUid);
	return line !== undefined && line.enabled && (jobId === undefined || line.work.jobId === jobId);
};
