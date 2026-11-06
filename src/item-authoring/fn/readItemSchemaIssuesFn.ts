import type { z } from "zod";
import { readTimerSchemaIssuesFn } from "~/item-schedule/fn/readTimerSchemaIssuesFn";
import { readOutcomeSchemaIssuesFn } from "~/production-authoring/fn/readOutcomeSchemaIssuesFn";

/** Explains a rejected item through its authored outcome variant, retaining exact field paths. */
export const readItemSchemaIssuesFn = (
	candidate: unknown,
	error: z.ZodError,
): readonly z.core.$ZodIssue[] =>
	readTimerSchemaIssuesFn(error.issues, candidate).flatMap((issue) =>
		readOutcomeSchemaIssuesFn(issue, candidate),
	);
