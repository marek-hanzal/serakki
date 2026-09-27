import { Effect } from "effect";
import { z } from "zod";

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
		issue.code === "unrecognized_keys"
			? issue.keys.map(
					(key) =>
						`${readIssuePathFn([
							...issue.path,
							key,
						])}: Unrecognized key: ${JSON.stringify(key)}`,
				)
			: [
					`${readIssuePathFn(issue.path) || "input"}: ${issue.message}`,
				],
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
		try: () => schema.parse(JSON.parse(input)),
		catch: readInputErrorFn,
	});
