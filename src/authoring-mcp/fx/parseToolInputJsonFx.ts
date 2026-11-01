import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { McpInputLimits } from "~/authoring-mcp/constant/McpInputLimits";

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

const readIssuePathFn = (path: readonly PropertyKey[]): string =>
	path.reduce<string>(
		(text, segment) =>
			typeof segment === "number"
				? `${text}[${segment}]`
				: `${text}${text === "" ? "" : "."}${String(segment)}`,
		"",
	);

const readInputErrorFn = (cause: unknown): unknown => {
	if (!(cause instanceof z.ZodError)) return cause;
	const details = cause.issues.flatMap((issue) =>
		match(issue)
			.with(
				{
					code: "unrecognized_keys",
				},
				({ keys, path }) =>
					keys.map(
						(key) =>
							`${readIssuePathFn([
								...path,
								key,
							])}: Unrecognized key: ${JSON.stringify(key)}`,
					),
			)
			.otherwise(({ path, message }) => [
				`${readIssuePathFn(path) || "input"}: ${message}`,
			]),
	);
	const visible = details.slice(0, 3);
	return new Error(
		`Invalid tool input: ${visible.join("; ")}${details.length > visible.length ? `; ${details.length - visible.length} more validation issue(s)` : ""}`,
	);
};

/** Decodes one serialized MCP authoring input through its canonical Zod schema. */
export const parseToolInputJsonFx = <Schema extends z.ZodType>(
	input: string,
	schema: Schema,
): Effect.Effect<z.output<Schema>, unknown, never> =>
	Effect.try({
		try: () => {
			const decoded: unknown = JSON.parse(input);
			const limitIssue = readInputLimitIssueFn(decoded);
			if (limitIssue !== undefined) throw new Error(limitIssue);
			return schema.parse(decoded);
		},
		catch: readInputErrorFn,
	});
