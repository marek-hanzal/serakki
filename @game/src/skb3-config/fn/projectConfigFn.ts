// long-file: 283 lines; one iterative projection shares Construct positions, shape checks and cycle handling.
import { ConstructLayout } from "~/skb3-config/constant/ConstructLayout";
import type { Layout } from "~/skb3-config/type/Layout";

type Task =
	| {
			readonly kind: "field";
			readonly source: unknown;
			readonly layout?: Layout | undefined;
			readonly target: object;
			readonly key: PropertyKey;
	  }
	| {
			readonly kind: "leave";
			readonly source: object;
	  };

interface Walk {
	readonly reading: boolean;
	readonly pending: Task[];
}

const invalid = {
	ok: false,
} as const;
const accessor = Symbol("Config accessor");
type Result =
	| typeof invalid
	| {
			readonly ok: true;
			readonly value: unknown;
	  };
type Container = Exclude<Layout, () => Layout>;

const ownFn = (source: object, key: PropertyKey): unknown => {
	const property = Object.getOwnPropertyDescriptor(source, key);
	if (!property?.enumerable) return undefined;
	return Object.hasOwn(property, "value") ? property.value : accessor;
};

const arrayFn = (source: unknown, length?: number): readonly unknown[] | undefined => {
	if (!Array.isArray(source) || Object.getPrototypeOf(source) !== Array.prototype)
		return undefined;
	return length === undefined || source.length === length ? source : undefined;
};

const recordFn = (source: object): object | undefined => {
	const proto = Object.getPrototypeOf(source);
	return proto === Object.prototype || proto === null ? source : undefined;
};

const setFn = (target: object, key: PropertyKey, value: unknown): void => {
	if (typeof key === "number" && Array.isArray(target)) target[key] = value;
	else if (value !== undefined) {
		Object.defineProperty(target, key, {
			value,
			enumerable: true,
			writable: true,
			configurable: true,
		});
	}
};

const uidFn = (key: string): number | string => {
	const uid = Number(key);
	return Number.isSafeInteger(uid) && uid > 0 && String(uid) === key ? uid : key;
};

const fieldsFn = (
	walk: Walk,
	fields: readonly Layout.Field[],
	source: object,
	target: object,
): void => {
	for (const [position, field] of fields.entries()) {
		const [name, layout] =
			typeof field === "string"
				? [
						field,
						undefined,
					]
				: field;
		walk.pending.push({
			kind: "field",
			source: ownFn(source, walk.reading ? position : name),
			layout,
			target,
			key: walk.reading ? name : position,
		});
	}
};

/** A variant's tag and common fields have fixed positions before its specific operands. */
const variantFn = (
	walk: Walk,
	source: object,
	layout: Extract<
		Layout,
		{
			kind: "variant";
		}
	>,
): object | undefined => {
	const common = [
		"type",
		...layout.common,
	];
	const record = walk.reading ? arrayFn(source, common.length + 1) : recordFn(source);
	if (!record) return undefined;
	const type = ownFn(record, walk.reading ? 0 : "type");
	if (type === accessor) return undefined;
	const fields =
		typeof type === "string" && Object.hasOwn(layout.cases, type)
			? (layout.cases[type] ?? [])
			: [];
	if (walk.reading) {
		const operands = arrayFn(ownFn(record, common.length), fields.length);
		if (!operands) return undefined;
		const result = {};
		fieldsFn(walk, common, record, result);
		fieldsFn(walk, fields, operands, result);
		return result;
	}
	const operands = new Array<unknown>(fields.length);
	const result = new Array<unknown>(common.length + 1);
	result[common.length] = operands;
	fieldsFn(walk, common, record, result);
	fieldsFn(walk, fields, record, operands);
	return result;
};

const entriesFn = (
	walk: Walk,
	source: object,
	layout: Extract<
		Layout,
		{
			kind: "entries" | "keys";
		}
	>,
): object | undefined => {
	if (!walk.reading) {
		const record = recordFn(source);
		if (!record) return undefined;
		const keys = Object.keys(record);
		if (layout.kind === "keys") return keys.map(uidFn);
		return keys.map((name) => {
			const entry = [
				uidFn(name),
				undefined,
			];
			walk.pending.push({
				kind: "field",
				source: ownFn(record, name),
				layout: layout.value,
				target: entry,
				key: 1,
			});
			return entry;
		});
	}
	const entries = arrayFn(source);
	if (!entries) return undefined;
	const result = {};
	for (const entry of entries) {
		if (layout.kind === "keys") {
			if (typeof entry !== "number" && typeof entry !== "string") return undefined;
			setFn(result, String(entry), {});
			continue;
		}
		const pair = arrayFn(entry, 2);
		if (!pair) return undefined;
		const [uid, value] = pair;
		if (typeof uid !== "number" && typeof uid !== "string") return undefined;
		walk.pending.push({
			kind: "field",
			source: value,
			layout: layout.value,
			target: result,
			key: String(uid),
		});
	}
	return result;
};

const containerFn = (walk: Walk, source: object, layout: Container): object | undefined => {
	switch (layout.kind) {
		case "record": {
			const record = walk.reading ? arrayFn(source, layout.fields.length) : recordFn(source);
			if (!record) return undefined;
			const result = walk.reading ? {} : new Array<unknown>(layout.fields.length);
			fieldsFn(walk, layout.fields, record, result);
			return result;
		}
		case "list": {
			const array = arrayFn(source);
			if (!array) return undefined;
			const length = array.length;
			const keys = walk.reading ? undefined : Reflect.ownKeys(array);
			if (keys && keys.length !== length + 1) return undefined;
			const result = new Array<unknown>(length);
			for (let position = 0; position < length; position++) {
				if (keys && keys[position] !== String(position)) return undefined;
				const value = ownFn(array, position);
				if (value === undefined || value === accessor) return undefined;
				walk.pending.push({
					kind: "field",
					source: value,
					layout: layout.element,
					target: result,
					key: position,
				});
			}
			return result;
		}
		case "variant":
			return variantFn(walk, source, layout);
		case "entries":
		case "keys":
			return entriesFn(walk, source, layout);
		default:
			layout satisfies never;
			return undefined;
	}
};

/** Projects named authoring data to fixed positions, or back for Construct inspection. */
export const projectConfigFn = (input: unknown, direction: "read" | "write"): Result => {
	try {
		const output: {
			value?: unknown;
		} = {};
		const walk: Walk = {
			reading: direction === "read",
			pending: [
				{
					kind: "field",
					source: input,
					layout: ConstructLayout,
					target: output,
					key: "value",
				},
			],
		};
		/* Iteration preserves nested Condition groups without using the JavaScript call stack. */
		const ancestors = new WeakSet<object>();
		for (let task = walk.pending.pop(); task; task = walk.pending.pop()) {
			if (task.kind === "leave") {
				ancestors.delete(task.source);
				continue;
			}
			const { source, key, target } = task;
			if (source === null || typeof source !== "object") {
				if (
					typeof source === "symbol" ||
					typeof source === "function" ||
					typeof source === "bigint"
				)
					return invalid;
				setFn(target, key, source);
				continue;
			}
			let layout = task.layout;
			while (typeof layout === "function") layout = layout();
			if (!layout || ancestors.has(source)) return invalid;
			ancestors.add(source);
			walk.pending.push({
				kind: "leave",
				source,
			});
			const result = containerFn(walk, source, layout);
			if (!result) return invalid;
			setFn(target, key, result);
		}
		return {
			ok: true,
			value: output.value,
		};
	} catch {
		return invalid;
	}
};
