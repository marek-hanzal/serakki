import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { z } from "zod";

/** Bounded, exact user-facing paths and reasons from canonical Zod issues. */
export const formatZodIssuesFn = (error: z.ZodError, limit: number): string => {
	const issues = error.issues.flatMap((issue) =>
		issue.code === "unrecognized_keys"
			? issue.keys.map(
					(key) =>
						`${formatDiagnosticPathFn([
							...issue.path,
							key,
						])}: ${issue.code}: Unrecognized key`,
				)
			: [
					`${formatDiagnosticPathFn(issue.path)}: ${issue.code}: ${issue.message}`,
				],
	);
	const visible = issues.slice(0, limit);
	return `${visible.join("\n")}${issues.length > visible.length ? `\n… ${issues.length - visible.length} more validation issue(s)` : ""}`;
};
