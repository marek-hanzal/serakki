import { type DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
interface DiagnosticValueResult {
	readonly value: DiagnosticValueSchema.Type;
	readonly truncated: boolean;
}

/**
 * Serialized length budget of one converted value. It leaves room for the record envelope below the
 * 64 KiB diagnostic record limit, so crash paths never build an unbounded value before that guard runs.
 */
const maxDiagnosticSerializedLength = 48 * 1_024;

const maxDiagnosticScalarLength = 8_192;

const maxDiagnosticDepth = 6;

const maxDiagnosticEntries = 100;

/** JSON escaping expands one UTF-16 code unit to at most six characters (`\u001f`). */
const maxJsonEscapeLength = 6;

const standardErrorKeys = new Set([
	"name",
	"message",
	"stack",
	"cause",
	"errors",
]);

/**
 * Scratch traversal state. `seen` tracks only the current path, so shared references are walked again;
 * `remaining` charges every emitted scalar, key and container, which bounds both output and work.
 */
interface DiagnosticTraversal {
	readonly seen: WeakSet<object>;
	remaining: number;
	truncated: boolean;
}

const toDiagnosticStringFn = (value: string, traversal: DiagnosticTraversal): string => {
	let bounded = value.slice(
		0,
		Math.min(maxDiagnosticScalarLength, Math.max(0, traversal.remaining - 2)),
	);
	let serializedLength = JSON.stringify(bounded).length;
	if (serializedLength > traversal.remaining) {
		bounded = bounded.slice(
			0,
			Math.max(0, Math.floor((traversal.remaining - 2) / maxJsonEscapeLength)),
		);
		serializedLength = JSON.stringify(bounded).length;
	}
	if (bounded.length !== value.length) traversal.truncated = true;
	traversal.remaining -= serializedLength;
	return bounded;
};

const toUnreadableDiagnosticValueFn = (
	cause: unknown,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	try {
		return toDiagnosticStringFn(`[Unreadable: ${String(cause)}]`, traversal);
	} catch {
		return toDiagnosticStringFn("[Unreadable]", traversal);
	}
};

const createDiagnosticRecordFn = (): Record<string, DiagnosticValueSchema.Type> =>
	Object.create(null);

const toDiagnosticScalarFn = (
	value: unknown,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	if (typeof value === "string") return toDiagnosticStringFn(value, traversal);
	if (typeof value === "number" && !Number.isFinite(value))
		return toDiagnosticStringFn(String(value), traversal);
	if (value === null || typeof value === "boolean" || typeof value === "number") {
		traversal.remaining -= String(value).length;
		return value;
	}
	return toDiagnosticStringFn(String(value), traversal);
};

/** Charges one entry's separator and key, refusing it once the budget cannot also hold a minimal value. */
const admitEntryFn = (traversal: DiagnosticTraversal, key?: string): boolean => {
	const overhead = 1 + (key === undefined ? 0 : JSON.stringify(key).length + 1);
	if (traversal.remaining < overhead + 2) {
		traversal.truncated = true;
		return false;
	}
	traversal.remaining -= overhead;
	return true;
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
	traversal.remaining -= 2;
	if (!admitEntryFn(traversal, "name")) return error;
	error.name = toDiagnosticStringFn(value.name, traversal);
	if (!admitEntryFn(traversal, "message")) return error;
	error.message = toDiagnosticStringFn(value.message, traversal);
	if (value.stack !== undefined) {
		if (!admitEntryFn(traversal, "stack")) return error;
		error.stack = toDiagnosticStringFn(value.stack, traversal);
	}
	if ("cause" in value && value.cause !== undefined) {
		if (!admitEntryFn(traversal, "cause")) return error;
		error.cause = toDiagnosticValueAtDepthFn(value.cause, depth + 1, traversal);
	}
	if (value instanceof AggregateError) {
		const causes: unknown[] = [];
		for (const cause of value.errors) {
			if (causes.length >= 20) break;
			causes.push(cause);
		}
		if (!admitEntryFn(traversal, "errors")) return error;
		error.errors = toDiagnosticValueAtDepthFn(causes, depth + 1, traversal);
	}
	for (const key of readKeysFn(value, traversal)) {
		if (standardErrorKeys.has(key)) continue;
		const boundedKey = key.slice(0, 100);
		if (!admitEntryFn(traversal, boundedKey)) break;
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
	const result: DiagnosticValueSchema.Type[] = [];
	traversal.remaining -= 2;
	if (value.length > maxDiagnosticEntries) traversal.truncated = true;
	for (const entry of value.slice(0, maxDiagnosticEntries)) {
		if (!admitEntryFn(traversal)) break;
		result.push(toDiagnosticValueAtDepthFn(entry, depth + 1, traversal));
	}
	return result;
};

const toDiagnosticObjectFn = (
	value: object,
	depth: number,
	traversal: DiagnosticTraversal,
): DiagnosticValueSchema.Type => {
	const result = createDiagnosticRecordFn();
	traversal.remaining -= 2;
	for (const key of readKeysFn(value, traversal)) {
		const boundedKey = key.slice(0, 100);
		if (!admitEntryFn(traversal, boundedKey)) break;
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
		if (traversal.seen.has(value)) return toDiagnosticStringFn("[Circular]", traversal);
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
		// The discarded subtree keeps its charge: overcounting the budget never breaks the bound.
		traversal.truncated = startingTruncated;
		return toUnreadableDiagnosticValueFn(cause, traversal);
	}
};

/**
 * Converts unknown failures and Effect/Pixi objects into diagnostic data bounded by depth, entries, scalar
 * length and one total serialized budget; descent stops and `truncated` is set once the budget is spent.
 */
export const toDiagnosticValueResultFn = (value: unknown): DiagnosticValueResult => {
	const traversal: DiagnosticTraversal = {
		seen: new WeakSet<object>(),
		remaining: maxDiagnosticSerializedLength,
		truncated: false,
	};
	return {
		value: toDiagnosticValueAtDepthFn(value, 0, traversal),
		truncated: traversal.truncated,
	};
};
