#pragma once

#include <array>
#include <string_view>

// The TypeScript primitives the generated SKB3 encoders and decoders call. They
// mirror Writer and Reader: minimal varints within safe integers, zigzag signed
// integers, f64 without negative zero as hundredths or tagged little-endian bits,
// and length-prefixed UTF-8.
// Helpers are emitted in this order and only when the generated code calls them.
namespace serakki::inline next {
    struct TypeScriptHelper {
        std::string_view name, source;
    };

    inline constexpr std::array<TypeScriptHelper, 16> typescript_writer_runtime{{
        {"WriterState", R"ts(interface WriterState {
	bytes: Uint8Array;
	view: DataView;
	size: number;
	error: string;
}
)ts"},
        {"textEncoder", R"ts(const textEncoder = new TextEncoder();
)ts"},
        {"reserveFn", R"ts(const reserveFn = (w: WriterState, count: number) => {
	if (w.bytes.length - w.size >= count) return;
	const bytes = new Uint8Array(Math.max(w.bytes.length * 2, w.size + count));
	bytes.set(w.bytes.subarray(0, w.size));
	w.bytes = bytes;
	w.view = new DataView(bytes.buffer);
};
)ts"},
        {"failFn", R"ts(const failFn = (w: WriterState, path: string): false => {
	if (w.error === "") w.error = path;
	return false;
};
)ts"},
        {"byteFn", R"ts(const byteFn = (w: WriterState, value: number) => {
	reserveFn(w, 1);
	w.bytes[w.size++] = value;
};
)ts"},
        {"varintFn", R"ts(const varintFn = (w: WriterState, value: number) => {
	reserveFn(w, 10);
	let rest = value;
	while (rest >= 128) {
		w.bytes[w.size++] = (rest % 128) + 128;
		rest = Math.floor(rest / 128);
	}
	w.bytes[w.size++] = rest;
};
)ts"},
        {"isObjectFn", R"ts(const isObjectFn = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
)ts"},
        {"keysFn", R"ts(const keysFn = (value: Record<string, unknown>, keys: readonly string[]) => {
	for (const key of Object.keys(value)) if (value[key] !== undefined && !keys.includes(key)) return false;
	return true;
};
)ts"},
        {"booleanFn", R"ts(const booleanFn = (w: WriterState, value: unknown, path: string) =>
	typeof value === "boolean" ? (byteFn(w, value ? 1 : 0), true) : failFn(w, path);
)ts"},
        {"unsignedFn", R"ts(const unsignedFn = (w: WriterState, value: unknown, minimum: number, maximum: number, path: string) =>
	typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum
		? (varintFn(w, value), true)
		: failFn(w, path);
)ts"},
        {"signedFn", R"ts(const signedFn = (w: WriterState, value: unknown, minimum: number, maximum: number, path: string) =>
	typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum
		? (varintFn(w, value >= 0 ? value * 2 : -value * 2 - 1), true)
		: failFn(w, path);
)ts"},
        {"realFn", R"ts(const realFn = (w: WriterState, value: unknown, path: string) => {
	if (typeof value !== "number" || !Number.isFinite(value)) return failFn(w, path);
	const real = value + 0;
	const units = Math.round(real * 100);
	if (Math.abs(units) <= 2 ** 50 && units / 100 === real) {
		varintFn(w, units >= 0 ? units * 4 : -units * 4 - 2);
		return true;
	}
	byteFn(w, 1);
	reserveFn(w, 8);
	w.view.setFloat64(w.size, real, true);
	w.size += 8;
	return true;
};
)ts"},
        {"textFn", R"ts(const textFn = (w: WriterState, value: unknown, path: string) => {
	if (typeof value !== "string") return failFn(w, path);
	const bytes = textEncoder.encode(value);
	varintFn(w, bytes.length);
	reserveFn(w, bytes.length);
	w.bytes.set(bytes, w.size);
	w.size += bytes.length;
	return true;
};
)ts"},
        {"arrayFn", R"ts(const arrayFn = (w: WriterState, value: unknown, entryFn: (entry: unknown) => boolean, path: string) => {
	if (!Array.isArray(value)) return failFn(w, path);
	varintFn(w, value.length);
	for (const entry of value) if (!entryFn(entry)) return false;
	return true;
};
)ts"},
        {"fixedFn", R"ts(const fixedFn = (
	w: WriterState,
	value: unknown,
	length: number,
	entryFn: (entry: unknown) => boolean,
	path: string,
) => {
	if (!Array.isArray(value) || value.length !== length) return failFn(w, path);
	for (const entry of value) if (!entryFn(entry)) return false;
	return true;
};
)ts"},
        {"keyedFn", R"ts(const keyedFn = (
	w: WriterState,
	value: unknown,
	keyFn: (key: unknown) => boolean,
	entryFn: (entry: unknown) => boolean,
	path: string,
) => {
	if (!isObjectFn(value)) return failFn(w, path);
	const keys = Object.keys(value);
	varintFn(w, keys.length);
	for (const key of keys) {
		const number = Number(key);
		if (String(number) !== key || !keyFn(number) || !entryFn(value[key])) return failFn(w, path);
	}
	return true;
};
)ts"},
    }};

    inline constexpr std::array<TypeScriptHelper, 11> typescript_reader_runtime{{
        {"ReaderState", R"ts(interface ReaderState {
	bytes: Uint8Array;
	view: DataView;
	offset: number;
	failed: boolean;
}
)ts"},
        {"textDecoder", R"ts(const textDecoder = new TextDecoder();
)ts"},
        {"byteFn", R"ts(const byteFn = (r: ReaderState) => {
	if (r.offset >= r.bytes.length) {
		r.failed = true;
		return 0;
	}
	return r.bytes[r.offset++];
};
)ts"},
        {"unsignedFn", R"ts(const unsignedFn = (r: ReaderState): number => {
	let value = 0;
	let scale = 1;
	for (let index = 0; index < 8; index++) {
		const part = byteFn(r);
		value += (part % 128) * scale;
		if (part < 128) {
			if ((part === 0 && index > 0) || value > Number.MAX_SAFE_INTEGER) r.failed = true;
			return value;
		}
		scale *= 128;
	}
	r.failed = true;
	return 0;
};
)ts"},
        {"signedFn", R"ts(const signedFn = (r: ReaderState) => {
	const value = unsignedFn(r);
	return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
};
)ts"},
        {"booleanFn", R"ts(const booleanFn = (r: ReaderState) => {
	const value = byteFn(r);
	if (value > 1) r.failed = true;
	return value === 1;
};
)ts"},
        {"realFn", R"ts(const realFn = (r: ReaderState) => {
	const tag = unsignedFn(r);
	if (tag % 2 === 0) {
		const zigzag = tag / 2;
		const units = zigzag % 2 === 0 ? zigzag / 2 : -(zigzag + 1) / 2;
		if (Math.abs(units) > 2 ** 50) r.failed = true;
		return units / 100;
	}
	if (tag !== 1 || r.bytes.length - r.offset < 8) {
		r.failed = true;
		return 0;
	}
	const value = r.view.getFloat64(r.offset, true);
	r.offset += 8;
	const units = Math.round(value * 100);
	if (!Number.isFinite(value) || Object.is(value, -0) || (Math.abs(units) <= 2 ** 50 && units / 100 === value))
		r.failed = true;
	return value;
};
)ts"},
        {"textFn", R"ts(const textFn = (r: ReaderState) => {
	const length = unsignedFn(r);
	if (length > r.bytes.length - r.offset) {
		r.failed = true;
		return "";
	}
	const value = textDecoder.decode(r.bytes.subarray(r.offset, r.offset + length));
	r.offset += length;
	return value;
};
)ts"},
        {"boundedFn", R"ts(const boundedFn = (r: ReaderState, minimum: number) => {
	const length = unsignedFn(r);
	if (minimum > 0 && length > (r.bytes.length - r.offset) / minimum) {
		r.failed = true;
		return 0;
	}
	return length;
};
)ts"},
        {"arrayFn", R"ts(const arrayFn = <T>(r: ReaderState, minimum: number, entryFn: () => T): T[] => {
	const length = boundedFn(r, minimum);
	const result: T[] = [];
	for (let index = 0; index < length && !r.failed; index++) result.push(entryFn());
	return result;
};
)ts"},
        {"keyedFn", R"ts(const keyedFn = (r: ReaderState, minimum: number, keyFn: () => number, entryFn: () => unknown) => {
	const length = boundedFn(r, minimum);
	const result: Record<string, unknown> = {};
	for (let index = 0; index < length && !r.failed; index++) {
		const key = keyFn();
		result[String(key)] = entryFn();
	}
	return result;
};
)ts"},
    }};
} // namespace serakki::inline next
