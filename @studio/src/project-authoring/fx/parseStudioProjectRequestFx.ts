import { Effect } from "effect";
import type { z } from "zod";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Parses one untrusted project request into the canonical repository error contract. */
export const parseStudioProjectRequestFx = <Value>(
	operation: ProjectRepositoryError["operation"],
	schema: z.ZodType<Value>,
	candidate: unknown,
): Effect.Effect<Value, ProjectRepositoryError, never> =>
	Effect.suspend(() => {
		const result = schema.safeParse(candidate);
		if (result.success) return Effect.succeed(result.data);
		return Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: "The Studio project request is invalid.",
				cause: result.error,
			}),
		);
	});
