import { Skb2 } from "~/engine-worker/constant/Skb2";

interface Writer {
	bytes: Uint8Array;
	view: DataView;
	readonly text: TextEncoder;
	offset: number;
	invalid: boolean;
}

interface Member {
	readonly key: string | undefined;
	readonly value: unknown;
}

interface ValueFrame {
	readonly source: object;
	readonly members: readonly Member[];
	at: number;
}

// This writer and every frame are invocation-local. Only the completed byte copy
// escapes; the input DTO and its descriptors are never changed or retained.
const reserveFn = (writer: Writer, count: number) => {
	const end = writer.offset + count;
	if (writer.invalid || !Number.isSafeInteger(end) || end > 0xffffffff) {
		writer.invalid = true;
		return false;
	}
	if (end > writer.bytes.byteLength) {
		const bytes = new Uint8Array(
			Math.max(end, Math.min(writer.bytes.byteLength * 2, 0xffffffff)),
		);
		bytes.set(writer.bytes);
		writer.bytes = bytes;
		writer.view = new DataView(bytes.buffer);
	}
	return true;
};
const byteFn = (writer: Writer, value: number) => {
	if (reserveFn(writer, 1)) writer.view.setUint8(writer.offset++, value);
};
const wordFn = (writer: Writer, value: number) => {
	if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
		writer.invalid = true;
		return;
	}
	if (!reserveFn(writer, 4)) return;
	writer.view.setUint32(writer.offset, value, true);
	writer.offset += 4;
};
const textFn = (writer: Writer, value: string) => {
	for (let at = 0; at < value.length; at++) {
		const code = value.charCodeAt(at);
		if (code >= 0xd800 && code <= 0xdbff) {
			const low = value.charCodeAt(++at);
			if (!(low >= 0xdc00 && low <= 0xdfff)) writer.invalid = true;
		} else if (code >= 0xdc00 && code <= 0xdfff) writer.invalid = true;
	}
	if (writer.invalid) return;
	const bytes = writer.text.encode(value);
	wordFn(writer, bytes.byteLength);
	if (!reserveFn(writer, bytes.byteLength)) return;
	writer.bytes.set(bytes, writer.offset);
	writer.offset += bytes.byteLength;
};

// Descriptor admission avoids executing accessors. Optional object fields may be
// absent on the wire; array holes/undefined would change positions and reject.
const membersFn = (source: object) => {
	try {
		const array: readonly unknown[] | undefined = Array.isArray(source) ? source : undefined;
		const prototype: unknown = Object.getPrototypeOf(source);
		if (
			array === undefined
				? prototype !== Object.prototype && prototype !== null
				: prototype !== Array.prototype
		)
			return undefined;
		const members: Member[] = [];
		for (const key of Reflect.ownKeys(source)) {
			if (typeof key !== "string") return undefined;
			const descriptor = Object.getOwnPropertyDescriptor(source, key);
			if (descriptor === undefined || !Object.hasOwn(descriptor, "value")) return undefined;
			if (array !== undefined) {
				if (key === "length") continue;
				if (key !== String(members.length)) return undefined;
			} else if (!descriptor.enumerable) continue;
			const value: unknown = descriptor.value;
			if (array === undefined && value === undefined) continue;
			members.push({
				key: array === undefined ? key : undefined,
				value,
			});
		}
		const length: unknown = Object.getOwnPropertyDescriptor(source, "length")?.value;
		if (array !== undefined && length !== members.length) return undefined;
		return {
			array: array !== undefined,
			members,
		};
	} catch {
		return undefined;
	}
};

/** Encode a plain numeric DTO as SKB2 kind 0 without a JSON text conversion. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One iterative SKB2 traversal keeps the writer, frame stack and ancestry checks together so nested values and cycle rejection share the same wire cursor.
export const encodeEngineMessageFn = (input: unknown): encodeEngineMessageFn.Result => {
	const failure = {
		ok: false,
		diagnostic: "Invalid C++ binary message value.",
	} as const;
	try {
		const bytes = new Uint8Array(256);
		const writer: Writer = {
			bytes,
			view: new DataView(bytes.buffer),
			text: new TextEncoder(),
			offset: 0,
			invalid: false,
		};
		wordFn(writer, Skb2.Magic);
		byteFn(writer, Skb2.MessageKind.Value);
		const frames: ValueFrame[] = [];
		const ancestors = new WeakSet<object>();
		let value = input;
		while (!writer.invalid) {
			// biome-ignore lint/plugin/no-switch: This wire hot path emits primitive value opcodes directly and rejects every unsupported JavaScript kind.
			switch (typeof value) {
				case "boolean":
					byteFn(writer, value ? Skb2.ValueTag.True : Skb2.ValueTag.False);
					break;
				case "number":
					if (!Number.isFinite(value)) return failure;
					byteFn(writer, Skb2.ValueTag.Number);
					if (reserveFn(writer, 8)) {
						writer.view.setFloat64(writer.offset, value, true);
						writer.offset += 8;
					}
					break;
				case "string":
					byteFn(writer, Skb2.ValueTag.String);
					textFn(writer, value);
					break;
				case "object": {
					if (value === null) {
						byteFn(writer, Skb2.ValueTag.Null);
						break;
					}
					if (ancestors.has(value)) return failure;
					const container = membersFn(value);
					if (container === undefined) return failure;
					byteFn(writer, container.array ? Skb2.ValueTag.Array : Skb2.ValueTag.Object);
					wordFn(writer, container.members.length);
					if (container.members.length !== 0) {
						ancestors.add(value);
						frames.push({
							source: value,
							members: container.members,
							at: 0,
						});
					}
					break;
				}
				default:
					return failure;
			}
			while (frames.length !== 0) {
				const completed = frames.at(-1);
				if (completed === undefined || completed.at !== completed.members.length) break;
				ancestors.delete(completed.source);
				frames.pop();
			}
			const frame = frames.at(-1);
			if (frame === undefined) {
				if (writer.invalid) return failure;
				return {
					ok: true,
					value: writer.bytes.slice(0, writer.offset),
				};
			}
			const member = frame.members[frame.at++];
			if (member === undefined) return failure;
			if (member.key !== undefined) textFn(writer, member.key);
			value = member.value;
		}
		return failure;
	} catch {
		return failure;
	}
};

export namespace encodeEngineMessageFn {
	export type Result =
		| {
				readonly ok: true;
				readonly value: Uint8Array;
		  }
		| {
				readonly ok: false;
				readonly diagnostic: string;
		  };
}
