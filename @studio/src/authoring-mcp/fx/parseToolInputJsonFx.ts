import { Effect } from "effect";
import type { z } from "zod";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { McpJsonInputError } from "~studio/authoring-mcp/error/McpJsonInputError";
import { createMcpInputValidationErrorFn } from "~studio/authoring-mcp/fn/createMcpInputValidationErrorFn";

// The SDK counts the outer input string as one member, so decoded JSON needs its own preflight.
const readInputLimitIssueFn = (value: unknown): string | undefined => {
	const pending = [
		{
			value,
			depth: 1,
		},
	];
	let elements = 0;
	while (pending.length > 0) {
		const current = pending.pop();
		if (current === undefined) break;
		if (current.value === null || typeof current.value !== "object") continue;
		for (const key in current.value) {
			if (!Object.hasOwn(current.value, key)) continue;
			if (++elements > McpInputLimits.serializedElements)
				return `Tool input exceeds the maximum of ${McpInputLimits.serializedElements} decoded elements.`;
			const child: unknown = Reflect.get(current.value, key);
			if (child === null || typeof child !== "object") continue;
			if (current.depth >= McpInputLimits.serializedDepth)
				return `Tool input exceeds the maximum nesting depth of ${McpInputLimits.serializedDepth} containers.`;
			pending.push({
				value: child,
				depth: current.depth + 1,
			});
		}
	}
	return undefined;
};

/** Decodes one serialized MCP authoring input through its canonical Zod schema; `readContextFn` names the authoring address of an issue path in the decoded JSON. */
export const parseToolInputJsonFx = <Schema extends z.ZodType>(
	input: string,
	schema: Schema,
	readContextFn?: (decoded: unknown, path: readonly (string | number)[]) => string | undefined,
): Effect.Effect<z.output<Schema>, McpJsonInputError> =>
	Effect.gen(function* () {
		const decoded: unknown = yield* Effect.try({
			try: () => JSON.parse(input),
			catch: () =>
				new McpJsonInputError({
					message: "Invalid JSON in input. Pass the payload as a serialized JSON object.",
					details: {
						code: "INVALID_JSON",
						issues: [],
						omittedIssues: 0,
					},
				}),
		});
		const limitIssue = readInputLimitIssueFn(decoded);
		if (limitIssue !== undefined)
			return yield* new McpJsonInputError({
				message: limitIssue,
				details: {
					code: "INVALID_TOOL_INPUT",
					issues: [
						{
							path: [],
							message: limitIssue,
						},
					],
					omittedIssues: 0,
				},
			});
		const parsed = schema.safeParse(decoded);
		if (!parsed.success)
			return yield* createMcpInputValidationErrorFn(
				parsed.error,
				readContextFn === undefined ? undefined : (path) => readContextFn(decoded, path),
			);
		return parsed.data;
	});
