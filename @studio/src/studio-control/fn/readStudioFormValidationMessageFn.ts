import { match, P } from "ts-pattern";

export namespace readStudioFormValidationMessageFn {
	/** A schema diagnostic with Zod's optional message details. */
	export interface Issue {
		readonly message: string;
		readonly path?: ReadonlyArray<
			| PropertyKey
			| {
					readonly key: PropertyKey;
			  }
		>;
		readonly code?: string;
		readonly expected?: string;
		readonly inclusive?: boolean;
		readonly maximum?: number | bigint;
		readonly minimum?: number | bigint;
		readonly origin?: string;
	}
}

/** Rewrites generic schema diagnostics into concise correction instructions. */
export const readStudioFormValidationMessageFn = (
	issue: readStudioFormValidationMessageFn.Issue,
) => {
	return match(issue)
		.with(
			{
				code: "invalid_type",
				expected: "int",
			},
			() => "Enter a whole number.",
		)
		.with(
			{
				code: "invalid_type",
				expected: "number",
			},
			() => "Enter a valid number.",
		)
		.with(
			{
				code: "invalid_type",
			},
			() => "Enter a valid value.",
		)
		.with(
			{
				code: "too_small",
				origin: "string",
				minimum: 1,
			},
			() => "Enter a value.",
		)
		.with(
			{
				code: "too_small",
				origin: "number",
				minimum: P.nonNullable,
			},
			({ minimum, inclusive }) =>
				inclusive === false
					? `Must be greater than ${minimum}.`
					: `Must be at least ${minimum}.`,
		)
		.with(
			{
				code: "too_small",
				origin: "array",
				minimum: 1,
			},
			() => "Add at least one item.",
		)
		.with(
			{
				code: "too_small",
				origin: "array",
				minimum: P.nonNullable,
			},
			({ minimum }) => `Add at least ${minimum} items.`,
		)
		.with(
			{
				code: "too_big",
				origin: "number",
				maximum: P.nonNullable,
			},
			({ maximum, inclusive }) =>
				inclusive === false
					? `Must be less than ${maximum}.`
					: `Must be at most ${maximum}.`,
		)
		.with(
			{
				code: "too_big",
				origin: "array",
				maximum: 1,
			},
			() => "Keep at most one item.",
		)
		.with(
			{
				code: "too_big",
				origin: "array",
				maximum: P.nonNullable,
			},
			({ maximum }) => `Keep at most ${maximum} items.`,
		)
		.with(
			{
				code: "invalid_value",
			},
			() => "Choose a valid value.",
		)
		.otherwise(({ message }) => message);
};
