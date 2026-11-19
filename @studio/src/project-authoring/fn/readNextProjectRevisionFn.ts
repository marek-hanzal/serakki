import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Result } from "effect";

import { ProjectRecordSchema } from "~studio/project-authoring/schema/ProjectRecordSchema";

/** A commit must advance both accepted freshness markers within the safe-integer contract. */
export const readNextProjectRevisionFn = ({
	nowMs,
	project,
}: {
	readonly nowMs: number;
	readonly project: Pick<ProjectPayloadSchema.Type, "updatedAtMs" | "revision">;
}): Result.Result<number, string> => {
	const revision = Math.max(nowMs, project.updatedAtMs + 1, project.revision + 1);
	return ProjectRecordSchema.shape.revision.safeParse(revision).success
		? Result.succeed(revision)
		: Result.fail(
				"A fresh Studio project revision cannot be issued within the safe-integer range.",
			);
};
