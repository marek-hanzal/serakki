import type { z } from "zod";

const pathFn = (path: readonly PropertyKey[]): string =>
	path.reduce<string>((text, segment) => {
		if (typeof segment === "number") return `${text}[${segment}]`;
		const key = String(segment);
		return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
			? `${text}${text === "" ? "" : "."}${key}`
			: `${text}[${JSON.stringify(key)}]`;
	}, "");

/** Bounded, lossless-enough user-facing paths and reasons from canonical Zod issues. */
export const formatZodIssuesFn = (error: z.ZodError, root: string, limit: number): string => {
	const issues = error.issues.flatMap((issue) =>
		issue.code === "unrecognized_keys"
			? issue.keys.map(
					(key) =>
						`${pathFn([
							...issue.path,
							key,
						])}: ${issue.code}: Unrecognized key: ${JSON.stringify(key)}`,
				)
			: [
					`${pathFn(issue.path) || root}: ${issue.code}: ${issue.message}`,
				],
	);
	const visible = issues.slice(0, limit);
	return `${visible.join("\n")}${issues.length > visible.length ? `\n… ${issues.length - visible.length} more validation issue(s)` : ""}`;
};
