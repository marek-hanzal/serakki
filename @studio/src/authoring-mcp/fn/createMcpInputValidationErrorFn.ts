import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { match } from "ts-pattern";
import type { z } from "zod";
import { McpJsonInputError } from "~studio/authoring-mcp/error/McpJsonInputError";

export const createMcpInputValidationErrorFn = (
	error: z.ZodError,
	readContextFn?: (path: readonly (string | number)[]) => string | undefined,
): McpJsonInputError => {
	const issues: McpJsonInputError["details"]["issues"][number][] = [];
	let issueCount = 0;
	let issueBytes = 2; // JSON array brackets
	const collectIssueFn = (path: readonly PropertyKey[], message: string, unknownKey?: string) => {
		issueCount++;
		if (issues.length === 20) return;
		const segments = path.map((segment) =>
			typeof segment === "symbol" ? String(segment) : segment,
		);
		if (unknownKey !== undefined) segments.push(unknownKey);
		const issue = {
			path: segments,
			message,
		};
		const bytes = Buffer.byteLength(JSON.stringify(issue)) + (issues.length === 0 ? 0 : 1);
		if (issueBytes + bytes > 8 * 1024) return;
		issueBytes += bytes;
		issues.push(issue);
	};
	for (const issue of error.issues)
		match(issue)
			.with(
				{
					code: "unrecognized_keys",
				},
				({ keys, path }) => {
					for (const key of keys) collectIssueFn(path, "Unrecognized key", key);
				},
			)
			.otherwise(({ path, message }) => collectIssueFn(path, message));
	const prefix = "Invalid tool input.";
	const preview: string[] = [];
	let length = prefix.length;
	const readOmittedFn = (count: number) => ` ${count} more validation issue(s).`;
	for (const { path, message } of issues.slice(0, 3)) {
		const context = readContextFn?.(path);
		const line = `${context === undefined ? "" : `${context}; `}${formatDiagnosticPathFn(path)}: ${message}`;
		const omitted = issueCount - preview.length - 1;
		if (length + 2 + line.length + (omitted === 0 ? 0 : readOmittedFn(omitted).length) > 512)
			continue;
		length += 2 + line.length;
		preview.push(line);
	}
	const omitted = issueCount - preview.length;
	const message = `${prefix}${preview.length === 0 ? "" : ` ${preview.join("; ")}`}${omitted === 0 ? "" : readOmittedFn(omitted)}`;
	return new McpJsonInputError({
		message,
		details: {
			code: "INVALID_TOOL_INPUT",
			issues,
			omittedIssues: issueCount - issues.length,
		},
	});
};
