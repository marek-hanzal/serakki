import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace canSubmitItemDetailLineFn {
	export interface Props {
		readonly detail: GameViewSchema.Detail;
		readonly productionUid: IdSchema.Type;
		readonly jobId?: RuntimeIdSchema.Type;
	}
}

/** Checks projected membership after the caller validates its live watch; the Worker owns admission. */
export const canSubmitItemDetailLineFn = ({
	detail,
	productionUid,
	jobId,
}: canSubmitItemDetailLineFn.Props): boolean => {
	const line = detail.lines.find((line) => line.productionUid === productionUid);
	return line !== undefined && line.enabled && (jobId === undefined || line.work.jobId === jobId);
};
