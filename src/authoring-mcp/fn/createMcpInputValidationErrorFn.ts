import { match } from "ts-pattern";
import type { z } from "zod";
import { McpJsonInputError } from "~/authoring-mcp/error/McpJsonInputError";

const readIssuePathFn = (path: readonly (string | number)[]): string =>
	path.reduce<string>(
		(text, segment) =>
			typeof segment === "number"
				? `${text}[${segment}]`
				: `${text}${text === "" ? "" : "."}${String(segment)}`,
		"",
	);

export const createMcpInputValidationErrorFn = (
	error: z.ZodError,
	contextMessage?: string,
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
	const preview = issues.slice(0, 3);
	const summary = preview
		.map(({ path, message }) => `${readIssuePathFn(path) || "input"}: ${message}`)
		.join("; ");
	const hiddenFromText = issueCount - preview.length;
	const message =
		contextMessage ??
		[
			"Invalid tool input.",
			summary,
			hiddenFromText > 0 ? `${hiddenFromText} more validation issue(s).` : "",
		]
			.filter(Boolean)
			.join(" ");
	return new McpJsonInputError({
		message: message.length > 512 ? `${message.slice(0, 511)}…` : message,
		details: {
			code: "INVALID_TOOL_INPUT",
			issues,
			omittedIssues: issueCount - issues.length,
		},
	});
};
