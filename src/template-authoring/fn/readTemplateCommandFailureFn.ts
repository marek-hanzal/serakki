import { type Cause, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Only an isolated expected authoring rejection belongs in a template command's inline error. */
export const readTemplateCommandFailureFn = (cause: Cause.Cause<unknown>) => {
	const failure = readExactCauseFailureFn(cause);
	if (Option.isNone(failure)) return Option.none();
	return failure.value instanceof ProjectOperationError ||
		failure.value instanceof ProjectRepositoryError
		? Option.some(failure.value)
		: Option.none();
};
