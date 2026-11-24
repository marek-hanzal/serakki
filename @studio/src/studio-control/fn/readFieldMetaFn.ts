import { z } from "zod";

export namespace readFieldMetaFn {
	export interface Output {
		/** The outermost `.describe()` or `.meta()` description down the wrapper chain. */
		readonly description?: string;
		/** Lower bound; admitted unless `minExclusive`. An integer field's exclusive bound is already the next integer. */
		readonly min?: number;
		/** Upper bound; admitted unless `maxExclusive`. An integer field's exclusive bound is already the next integer. */
		readonly max?: number;
		/** A decimal field rejects `min` itself (`gt`, `positive`). */
		readonly minExclusive: boolean;
		/** A decimal field rejects `max` itself (`lt`, `negative`). */
		readonly maxExclusive: boolean;
		/** The field admits whole numbers only (`int`). */
		readonly integer: boolean;
		/** The schema's own `multipleOf`; UI stepping granularity stays with the control. */
		readonly step?: number;
	}
}

/** Wrappers whose inner schema is the value a control edits; a pipe edits its input. */
const readInnerFn = (field: z.core.$ZodType): z.core.$ZodType | undefined => {
	if (
		field instanceof z.ZodOptional ||
		field instanceof z.ZodNullable ||
		field instanceof z.ZodDefault ||
		field instanceof z.ZodReadonly
	)
		return field.unwrap();
	if (field instanceof z.ZodPipe) return field.in;
	return undefined;
};

/** The tighter of an inclusive and an exclusive bound; `inward` points into the admitted range. */
const readBoundFn = (
	inclusive: number | undefined,
	exclusive: number | undefined,
	inward: 1 | -1,
	integer: boolean,
) => {
	if (
		exclusive === undefined ||
		(inclusive !== undefined && inclusive * inward > exclusive * inward)
	)
		return {
			value: inclusive,
			exclusive: false,
		};
	return integer
		? {
				value: exclusive + inward,
				exclusive: false,
			}
		: {
				value: exclusive,
				exclusive: true,
			};
};

/**
 * Reads the ⓘ help text and numeric input bounds a Zod field schema owns, so Studio controls
 * never copy them. Bounds come from the public JSON Schema projection, the same projection the
 * MCP schema tool serves.
 */
export const readFieldMetaFn = (field: z.core.$ZodType): readFieldMetaFn.Output => {
	let description: string | undefined;
	let current: z.core.$ZodType | undefined = field;
	let edited = field;
	while (current !== undefined) {
		description ??= z.globalRegistry.get(current)?.description;
		edited = current;
		current = readInnerFn(current);
	}
	if (!(edited instanceof z.ZodNumber))
		return {
			description,
			minExclusive: false,
			maxExclusive: false,
			integer: false,
		};
	// An empty metadata registry keeps catalog IDs from turning the bounds into references.
	const json = z.toJSONSchema(edited, {
		io: "input",
		metadata: z.registry(),
	});
	const integer = json.type === "integer";
	// Draft 2020-12 output states exclusive bounds as numbers, never as draft-4 flags.
	const min = readBoundFn(
		json.minimum,
		typeof json.exclusiveMinimum === "number" ? json.exclusiveMinimum : undefined,
		1,
		integer,
	);
	const max = readBoundFn(
		json.maximum,
		typeof json.exclusiveMaximum === "number" ? json.exclusiveMaximum : undefined,
		-1,
		integer,
	);
	return {
		description,
		min: min.value,
		max: max.value,
		minExclusive: min.exclusive,
		maxExclusive: max.exclusive,
		integer,
		step: json.multipleOf,
	};
};
