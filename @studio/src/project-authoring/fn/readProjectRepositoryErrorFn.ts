import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** A failure already attributed to this operation passes through unchanged; anything else becomes this operation's failure. */
export const readProjectRepositoryErrorFn = (
	operation: ProjectRepositoryOperation,
	message: string,
	cause?: unknown,
) =>
	cause instanceof ProjectRepositoryError && cause.operation === operation
		? cause
		: new ProjectRepositoryError({
				operation,
				message,
				cause,
			});
