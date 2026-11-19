import { Result } from "effect";

export namespace readJsonPointerFn {
	export interface Selection {
		readonly value: unknown;
		readonly tokens: readonly string[];
	}
}

/** Selects an RFC 6901 path in JSON data without following references or inherited members. */
export const readJsonPointerFn = (
	root: unknown,
	pointer: string,
): Result.Result<readJsonPointerFn.Selection, string> => {
	if ((pointer !== "" && !pointer.startsWith("/")) || /~(?![01])/u.test(pointer))
		return Result.fail(`Invalid JSON Pointer: ${JSON.stringify(pointer)}.`);
	const tokens =
		pointer === ""
			? []
			: pointer
					.slice(1)
					.split("/")
					.map((token) =>
						token.replace(/~[01]/gu, (escape) => (escape === "~1" ? "/" : "~")),
					);
	let value: unknown = root;
	for (const token of tokens) {
		if (typeof value !== "object" || value === null)
			return Result.fail(
				`JSON Pointer ${JSON.stringify(pointer)} traverses a non-container.`,
			);
		if (
			Array.isArray(value) &&
			(!/^(0|[1-9][0-9]*)$/u.test(token) || !Number.isSafeInteger(Number(token)))
		)
			return Result.fail(`Invalid array index ${JSON.stringify(token)} in JSON Pointer.`);
		const member = Object.getOwnPropertyDescriptor(value, token);
		// Schema documents are JSON data: lookup never invokes accessors or visits prototypes.
		if (member === undefined || !Object.hasOwn(member, "value"))
			return Result.fail(`JSON Pointer member ${JSON.stringify(token)} does not exist.`);
		value = member.value;
	}
	return Result.succeed({
		value,
		tokens,
	});
};
