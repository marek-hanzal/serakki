import type { CallToolResult } from "@modelcontextprotocol/server";
import { match, P } from "ts-pattern";
import { McpJsonInputError } from "~studio/authoring-mcp/error/McpJsonInputError";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { formatMcpErrorFn } from "~studio/authoring-mcp/fn/formatMcpErrorFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

const resourceUsagePathLimit = 20;

/** The one tool failure shape: `isError` and one JSON text `{error:{code,message,...}}`. */
export const readToolFailureResultFn = (cause: unknown): CallToolResult => ({
	isError: true,
	content: [
		{
			type: "text",
			text: JSON.stringify({
				error: match(cause)
					.with(P.instanceOf(McpReadSuggestionError), ({ message, suggestions }) => ({
						code: "OPERATION_FAILED",
						message,
						suggestions,
					}))
					.with(P.instanceOf(McpJsonInputError), ({ message, details }) => ({
						code: details.code,
						message,
						issues: details.issues,
						omittedIssues: details.omittedIssues,
					}))
					.with(
						P.instanceOf(ProjectRepositoryError).and({
							reason: "snapshot-conflict",
						}),
						({ message }) => ({
							code: "STALE_PROJECT_SNAPSHOT",
							message,
						}),
					)
					.with(
						P.instanceOf(ProjectRepositoryError).and({
							resourceUsagePaths: P.array(),
						}),
						({ message, resourceUsagePaths }) => ({
							code: "RESOURCE_IN_USE",
							message,
							paths: resourceUsagePaths.slice(0, resourceUsagePathLimit),
							omittedPaths: Math.max(
								0,
								resourceUsagePaths.length - resourceUsagePathLimit,
							),
						}),
					)
					.otherwise((cause) => ({
						code: "OPERATION_FAILED",
						message: formatMcpErrorFn(cause),
					})),
			}),
		},
	],
});
