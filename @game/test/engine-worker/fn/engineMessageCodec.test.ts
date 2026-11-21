// long-file: 335 lines; byte-level SKB3 codec proofs share wire fixtures for admission and exact decoded values per docs/skb3.md.
import { describe, expect, it } from "@effect/vitest";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";

const bytesFn = (...parts: readonly (number | Uint8Array)[]) => {
	const output = new Uint8Array(
		parts.reduce<number>(
			(sum, part) => sum + (typeof part === "number" ? 1 : part.byteLength),
			0,
		),
	);
	let at = 0;
	for (const part of parts) {
		if (typeof part === "number") output[at++] = part;
		else {
			output.set(part, at);
			at += part.byteLength;
		}
	}
	return output;
};
const varintFn = (value: number) => {
	const out: number[] = [];
	let v = value;
	while (v >= 0x80) {
		out.push((v % 128) | 0x80);
		v = Math.floor(v / 128);
	}
	out.push(v);
	return Uint8Array.from(out);
};
const longF64Fn = (value: number) => {
	const bytes = new Uint8Array(9);
	bytes[0] = 1;
	new DataView(bytes.buffer).setFloat64(1, value, true);
	return bytes;
};
const textFn = (value: string) => {
	const bytes = new TextEncoder().encode(value);
	return bytesFn(varintFn(bytes.byteLength), bytes);
};
const magic = Uint8Array.from([0x53, 0x4b, 0x42, 0x33]);
const cmdHeaderFn = (op: number, events = 0, flags = 0) =>
	bytesFn(
		magic,
		Skb3.MessageKind.Command,
		flags,
		varintFn(op),
		varintFn(Number.MAX_SAFE_INTEGER),
		varintFn(Number.MAX_SAFE_INTEGER),
		varintFn(events),
	);

describe("C++ SKB3 binary message bytes", () => {
	it("round-trips owned generic DTO bytes with -0 normalization and optional-field omission", () => {
		const values = [
			null,
			false,
			true,
			-0,
			-65,
			Number.MIN_SAFE_INTEGER,
			Number.MAX_SAFE_INTEGER,
			"\uFEFF\0ř 🐾",
		];
		const source = {
			values: values.slice(),
			optional: undefined,
			["__proto__"]: {
				safe: true,
			},
			["\uFEFFkey"]: "\uFEFFvalue",
		};
		const encoded = encodeEngineMessageFn(source);
		expect(encoded.ok).toBe(true);
		if (!encoded.ok) return;
		expect(encoded.value).toEqual(
			bytesFn(
				magic,
				Skb3.MessageKind.Value,
				Skb3.ValueTag.Object,
				varintFn(3),
				textFn("values"),
				Skb3.ValueTag.Array,
				varintFn(8),
				Skb3.ValueTag.Null,
				Skb3.ValueTag.False,
				Skb3.ValueTag.True,
				Skb3.ValueTag.Integer,
				0,
				Skb3.ValueTag.Integer,
				bytesFn(0x81, 0x01),
				Skb3.ValueTag.Integer,
				bytesFn(0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x1f),
				Skb3.ValueTag.Integer,
				bytesFn(0xfe, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x1f),
				Skb3.ValueTag.String,
				textFn("\uFEFF\0ř 🐾"),
				textFn("__proto__"),
				Skb3.ValueTag.Object,
				varintFn(1),
				textFn("safe"),
				Skb3.ValueTag.True,
				textFn("\uFEFFkey"),
				Skb3.ValueTag.String,
				textFn("\uFEFFvalue"),
			),
		);
		source.values[3] = 42;
		const padded = bytesFn(255, encoded.value, 255);
		const view = padded.subarray(1, padded.byteLength - 1);
		const decoded = decodeEngineMessageFn(view);
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		values[3] = 0;
		const expected = {
			values,
			["__proto__"]: {
				safe: true,
			},
			["\uFEFFkey"]: "\uFEFFvalue",
		};
		expect(decoded.value).toEqual(expected);
		expect(Object.prototype).not.toHaveProperty("safe");
		expect(source).toHaveProperty("optional");
		view.fill(0);
		expect(decoded.value).toEqual(expected);
	});

	it("rejects a fractional value in Construct.config", () => {
		const construct = {
			config: { start: { timeOfDayMs: 1 } },
			preferences: { simpleMode: false, cheats: false },
			initial: { kind: "new", random: [1, 2, 3, 4] },
		};
		expect(encodeEngineMessageFn(construct).ok).toBe(true);
		construct.config.start.timeOfDayMs = 0.5;
		expect(encodeEngineMessageFn(construct).ok).toBe(false);
	});

	it("rejects unsupported DTOs and malformed generic messages without invoking getters", () => {
		let reads = 0;
		const accessor = Object.defineProperty({}, "value", {
			enumerable: true,
			get: () => {
				reads++;
				return 1;
			},
		});
		const arrayAccessor = Object.defineProperty([0], "0", {
			get: () => {
				reads++;
				return 1;
			},
		});
		const cycle: {
			self?: unknown;
		} = {};
		cycle.self = cycle;
		for (const value of [
			undefined,
			() => 1,
			1n,
			NaN,
			Infinity,
			0.5,
			Number.MIN_SAFE_INTEGER - 1,
			Number.MAX_SAFE_INTEGER + 1,
			new Date(0),
			new Uint8Array(1),
			[undefined],
			new Array(1),
			{ value: Symbol("unsupported") },
			{ value: "\ud800" },
			{ ["\udc00"]: 1 },
			accessor,
			arrayAccessor,
			cycle,
		])
			expect(encodeEngineMessageFn(value).ok).toBe(false);
		expect(reads).toBe(0);
		const shared = { value: 1 };
		expect(encodeEngineMessageFn({ left: shared, right: shared }).ok).toBe(true);

		const generic = (...body: readonly (number | Uint8Array)[]) =>
			bytesFn(magic, Skb3.MessageKind.Value, ...body);
		for (const bytes of [
			bytesFn(magic, 8, 0),
			generic(255),
			generic(0, 0),
			generic(Skb3.ValueTag.Array, varintFn(0xffffffff)),
			generic(Skb3.ValueTag.Object, varintFn(1)),
			generic(3),
			generic(Skb3.ValueTag.Integer, 0x80, 0x00),
			generic(Skb3.ValueTag.Integer, varintFn(2 ** 54)),
			generic(Skb3.ValueTag.Integer, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x1f),
			generic(Skb3.ValueTag.Array, 0x80, 0x00), // non-minimal varint
			generic(Skb3.ValueTag.String, varintFn(1), 255),
			generic(Skb3.ValueTag.String, varintFn(2), 0xc0, 0xaf),
			generic(Skb3.ValueTag.String, varintFn(3), 0xed, 0xa0, 0x80),
			generic(Skb3.ValueTag.String, varintFn(0xffffffff)),
		])
			expect(decodeEngineMessageFn(bytes).ok).toBe(false);
		const complete = generic(
			Skb3.ValueTag.Object,
			varintFn(1),
			textFn("value"),
			Skb3.ValueTag.Integer,
			varintFn(300),
		);
		for (let size = 0; size < complete.byteLength; size++)
			expect(decodeEngineMessageFn(complete.subarray(0, size)).ok).toBe(false);
	});

	it("preserves exact numeric/owned values in SKB3 command replies at a sliced byte boundary", () => {
		const source = bytesFn(
			cmdHeaderFn(Skb3.Command["simulation.advance"], 3, 1),
			Skb3.EventTag.SpaceInit,
			varintFn(2 ** 40),
			varintFn(0xfffffffe),
			Skb3.EventTag.SpaceReset,
			varintFn(2 ** 40),
			varintFn(0xffffffff),
			Skb3.EventTag.CounterChanged,
			varintFn(Number.MAX_SAFE_INTEGER),
			varintFn(0xffffffff),
			varintFn(10),
			3,
			0,
			3, // min -2
			varintFn(200), // max 100
			3,
			4, // value 2
			3,
			varintFn(200),
			0, // outcome ok
			varintFn(100), // simulatedMs
			longF64Fn(0.125), // coreMs
		);
		const padded = new Uint8Array(source.byteLength + 16);
		padded.set(source, 7);
		const view = padded.subarray(7, 7 + source.byteLength);
		const decoded = decodeEngineMessageFn(view);
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		const reply = NativeCommandReplySchema.parse(decoded.value);
		const expected = {
			sequence: Number.MAX_SAFE_INTEGER,
			identityCursor: Number.MAX_SAFE_INTEGER,
			events: [
				{
					type: "space:init",
					space: 2 ** 40,
					spaceUid: 0xfffffffe,
				},
				{
					type: "space:reset",
					space: 2 ** 40,
					spaceUid: 0xffffffff,
				},
				{
					type: "counter:changed",
					itemId: Number.MAX_SAFE_INTEGER,
					itemUid: 0xffffffff,
					counterUid: 10,
					previous: {
						value: 0,
						min: -2,
						max: 100,
					},
					state: {
						value: 2,
						min: -2,
						max: 100,
					},
				},
			],
			outcome: {
				kind: "ok",
				result: 100,
			},
			coreMs: 0.125,
		};
		expect(reply).toEqual(expected);
		view.fill(0);
		expect(NativeCommandReplySchema.parse(decoded.value)).toEqual(expected);
	});

	it("rejects partial/corrupt replies and bounds 8192-deep nested values", () => {
		const empty = bytesFn(cmdHeaderFn(Skb3.Command["game.start"]), 0);
		const measured = bytesFn(cmdHeaderFn(Skb3.Command["game.start"], 0, 1), 0);
		for (let size = 0; size < empty.byteLength; size++)
			expect(decodeEngineMessageFn(empty.subarray(0, size)).ok).toBe(false);
		const unknownFlag = empty.slice();
		unknownFlag[5] = 2;
		for (const bytes of [
			bytesFn(empty, 0),
			unknownFlag,
			bytesFn(cmdHeaderFn(Skb3.Command["game.start"], 1), 255, 0),
			bytesFn(measured, longF64Fn(NaN)),
			bytesFn(measured, longF64Fn(Infinity)),
			bytesFn(measured, longF64Fn(-0)),
			bytesFn(measured, longF64Fn(1.5)), // non-canonical long form
			bytesFn(measured, 3), // odd f64 tag outside encoding
			new TextEncoder().encode('{"sequence":1,"events":[]}'),
			bytesFn(new TextEncoder().encode("SKB2"), 1, 0),
		])
			expect(decodeEngineMessageFn(bytes).ok).toBe(false);

		const depth = 8192;
		const layers = new Uint8Array(depth * 2);
		for (let i = 0; i < depth; i++) {
			layers[i * 2] = Skb3.ValueTag.Array;
			layers[i * 2 + 1] = 1;
		}
		const generic = bytesFn(magic, Skb3.MessageKind.Value, layers, Skb3.ValueTag.Null);
		const genericDecoded = decodeEngineMessageFn(generic);
		expect(genericDecoded.ok).toBe(true);
		if (!genericDecoded.ok) return;
		let value = genericDecoded.value;
		for (let i = 0; i < depth; i++) {
			if (!Array.isArray(value) || value.length !== 1)
				throw new Error("Nested value changed");
			value = value[0];
		}
		expect(value).toBeNull();
		const encoded = encodeEngineMessageFn(genericDecoded.value);
		expect(encoded.ok).toBe(true);
		if (!encoded.ok) return;
		expect(encoded.value).toEqual(generic);
	});
});
