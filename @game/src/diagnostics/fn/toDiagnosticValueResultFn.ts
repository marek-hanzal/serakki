import { type DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
interface DiagnosticValueResult {
	readonly value: DiagnosticValueSchema.Type;
	readonly truncated: boolean;
}

const maxDiagnosticScalarLength = 8_192;

const maxDiagnosticDepth = 6;

const maxDiagnosticEntries = 100;

const standardErrorKeys = new Set([
	"name",
	"message",
	"stack",
	"cause",
	"errors",
]);

/** Scratch traversal state; the record-size guard at submission owns the total encoded size. */
interface DiagnosticTraversal {
	readonly seen: WeakSet<object>;
	truncated: boolean;
}

const toDiagnosticStringFn = (value: string, traversal: DiagnosticTraversal): string => {
	if (value.length <= maxDiagnosticScalarLength) return value;
	traversal.truncated = true;
	return value.slice(0, maxDiagnosticScalarLength);
};

const toUnreadableDiagnosticValueFn = (
	cause: unknown,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	try {
		return toDiagnosticStringFn(`[Unreadable: ${String(cause)}]`, traversal);
	} catch {
		return "[Unreadable]";
	}
};

const createDiagnosticRecordFn = (): Record<string, DiagnosticValueSchema.Type> =>
	Object.create(null);

const toDiagnosticScalarFn = (
	value: unknown,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	if (typeof value === "string") return toDiagnosticStringFn(value, traversal);
	if (typeof value === "number" && !Number.isFinite(value)) return String(value);
	if (value === null || typeof value === "boolean" || typeof value === "number") return value;
	return toDiagnosticStringFn(String(value), traversal);
};

const readKeysFn = (value: object, traversal: DiagnosticTraversal): readonly string[] => {
	const keys = Object.keys(value);
	if (keys.length > maxDiagnosticEntries) traversal.truncated = true;
	return keys.slice(0, maxDiagnosticEntries);
};

const toDiagnosticErrorFn = (
	value: Error,
	depth: number,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	const error = createDiagnosticRecordFn();
	error.name = toDiagnosticStringFn(value.name, traversal);
	error.message = toDiagnosticStringFn(value.message, traversal);
	if (value.stack !== undefined) error.stack = toDiagnosticStringFn(value.stack, traversal);
	if ("cause" in value && value.cause !== undefined)
		error.cause = toDiagnosticValueAtDepthFn(value.cause, depth + 1, traversal);
	if (value instanceof AggregateError) {
		const causes: unknown[] = [];
		for (const cause of value.errors) {
			if (causes.length >= 20) break;
			causes.push(cause);
		}
		error.errors = toDiagnosticValueAtDepthFn(causes, depth + 1, traversal);
	}
	for (const key of readKeysFn(value, traversal)) {
		if (standardErrorKeys.has(key)) continue;
		const boundedKey = key.slice(0, 100);
		try {
			error[boundedKey] = toDiagnosticValueAtDepthFn(Reflect.get(value, key), 0, traversal);
		} catch (cause) {
			error[boundedKey] = toUnreadableDiagnosticValueFn(cause, traversal);
		}
	}
	return error;
};

const toDiagnosticArrayFn = (
	value: readonly unknown[],
	depth: number,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	if (value.length > maxDiagnosticEntries) traversal.truncated = true;
	return value
		.slice(0, maxDiagnosticEntries)
		.map((entry) => toDiagnosticValueAtDepthFn(entry, depth + 1, traversal));
};

const toDiagnosticObjectFn = (
	value: object,
	depth: number,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	const result = createDiagnosticRecordFn();
	for (const key of readKeysFn(value, traversal)) {
		const boundedKey = key.slice(0, 100);
		try {
			result[boundedKey] = toDiagnosticValueAtDepthFn(
				Reflect.get(value, key),
				depth + 1,
				traversal,
			);
		} catch (cause) {
			result[boundedKey] = toUnreadableDiagnosticValueFn(cause, traversal);
		}
	}
	return result;
};

const toDiagnosticValueAtDepthFn = (
	value: unknown,
	depth: number,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	const startingTruncated = traversal.truncated;
	try {
		if (value === null || typeof value !== "object")
			return toDiagnosticScalarFn(value, traversal);
		if (traversal.seen.has(value)) return "[Circular]";
		if (depth >= maxDiagnosticDepth) {
			traversal.truncated = true;
			return toDiagnosticStringFn(`[${value.constructor?.name ?? "Object"}]`, traversal);
		}
		traversal.seen.add(value);
		let result: DiagnosticValueSchema.Type;
		if (value instanceof Error) result = toDiagnosticErrorFn(value, depth, traversal);
		else if (Array.isArray(value)) result = toDiagnosticArrayFn(value, depth, traversal);
		else result = toDiagnosticObjectFn(value, depth, traversal);
		traversal.seen.delete(value);
		return result;
	} catch (cause) {
		if (value !== null && typeof value === "object") traversal.seen.delete(value);
		traversal.truncated = startingTruncated;
		return toUnreadableDiagnosticValueFn(cause, traversal);
	}
};

/** Converts unknown failures and Effect/Pixi objects into depth-, entry- and scalar-bounded diagnostic data. */
export const toDiagnosticValueResultFn = (value: unknown): DiagnosticValueResult => {
	const traversal: DiagnosticTraversal = {
		seen: new WeakSet<object>(),
		truncated: false,
	};
	return {
		value: toDiagnosticValueAtDepthFn(value, 0, traversal),
		truncated: traversal.truncated,
	};
};
