// long-file: 370 lines; byte-level SKB2 codec proofs share wire fixtures for admission and exact decoded values.
import { describe, expect, it } from "@effect/vitest";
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
const wordFn = (value: number) => {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, value, true);
	return bytes;
};
const numberFn = (value: number) => {
	const bytes = new Uint8Array(8);
	new DataView(bytes.buffer).setFloat64(0, value, true);
	return bytes;
};
const textFn = (value: string) => {
	const bytes = new TextEncoder().encode(value);
	return bytesFn(wordFn(bytes.byteLength), bytes);
};
const headerFn = (events = 0, flags = 0) =>
	bytesFn(
		wordFn(0x32424b53),
		1,
		flags,
		numberFn(Number.MAX_SAFE_INTEGER),
		numberFn(Number.MAX_SAFE_INTEGER),
		wordFn(events),
	);

describe("C++ binary message bytes", () => {
	it("round-trips owned generic DTO bytes with explicit optional-field omission", () => {
		const source = {
			values: [
				null,
				false,
				true,
				-0,
				"\uFEFF\0ř 🐾",
			],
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
				wordFn(0x32424b53),
				0,
				6,
				wordFn(3),
				textFn("values"),
				5,
				wordFn(5),
				0,
				1,
				2,
				3,
				numberFn(-0),
				4,
				textFn("\uFEFF\0ř 🐾"),
				textFn("__proto__"),
				6,
				wordFn(1),
				textFn("safe"),
				2,
				textFn("\uFEFFkey"),
				4,
				textFn("\uFEFFvalue"),
			),
		);
		source.values[3] = 42;
		const padded = bytesFn(255, encoded.value, 255);
		const view = padded.subarray(1, padded.byteLength - 1);
		const decoded = decodeEngineMessageFn(view);
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		const expected = {
			values: [
				null,
				false,
				true,
				-0,
				"\uFEFF\0ř 🐾",
			],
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

	it("rejects unsupported DTOs and malformed generic messages without invoking getters", () => {
		let reads = 0;
		const accessor = Object.defineProperty({}, "value", {
			enumerable: true,
			get: () => {
				reads++;
				return 1;
			},
		});
		const arrayAccessor = Object.defineProperty(
			[
				0,
			],
			"0",
			{
				get: () => {
					reads++;
					return 1;
				},
			},
		);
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
			new Date(0),
			new Uint8Array(1),
			[
				undefined,
			],
			new Array(1),
			{
				value: Symbol("unsupported"),
			},
			{
				value: "\ud800",
			},
			{
				["\udc00"]: 1,
			},
			accessor,
			arrayAccessor,
			cycle,
		])
			expect(encodeEngineMessageFn(value).ok).toBe(false);
		expect(reads).toBe(0);
		const shared = {
			value: 1,
		};
		expect(
			encodeEngineMessageFn({
				left: shared,
				right: shared,
			}).ok,
		).toBe(true);
		const generic = (...body: readonly (number | Uint8Array)[]) =>
			bytesFn(wordFn(0x32424b53), 0, ...body);
		for (const bytes of [
			bytesFn(wordFn(0x32424b53), 2, 0),
			generic(255),
			generic(0, 0),
			generic(5, wordFn(0xffffffff)),
			generic(6, wordFn(1)),
			generic(3, numberFn(NaN)),
			generic(3, numberFn(Infinity)),
			generic(4, wordFn(1), 255),
			generic(4, wordFn(2), 0xc0, 0xaf),
			generic(4, wordFn(3), 0xed, 0xa0, 0x80),
			generic(4, wordFn(0xffffffff)),
		])
			expect(decodeEngineMessageFn(bytes).ok).toBe(false);
		const complete = generic(6, wordFn(1), textFn("value"), 3, numberFn(1.5));
		for (let size = 0; size < complete.byteLength; size++)
			expect(decodeEngineMessageFn(complete.subarray(0, size)).ok).toBe(false);
	});

	it("preserves exact numeric/owned values at a sliced byte boundary", () => {
		const source = bytesFn(
			headerFn(3, 1),
			14,
			numberFn(2 ** 40),
			wordFn(0xfffffffe),
			3,
			numberFn(2 ** 40),
			wordFn(0xffffffff),
			9,
			numberFn(Number.MAX_SAFE_INTEGER),
			wordFn(0xffffffff),
			wordFn(10),
			3,
			numberFn(-0),
			numberFn(-1.25),
			numberFn(100),
			0,
			numberFn(1.5),
			0,
			6,
			wordFn(3),
			textFn("nested"),
			5,
			wordFn(4),
			0,
			2,
			3,
			numberFn(-0),
			4,
			textFn('\uFEFF\0"ř 🐾'),
			textFn("__proto__"),
			6,
			wordFn(1),
			textFn("safe"),
			2,
			textFn("\uFEFFkey"),
			4,
			textFn("\uFEFFvalue"),
			numberFn(0.125),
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
						value: -0,
						min: -1.25,
						max: 100,
					},
					state: {
						value: 1.5,
					},
				},
			],
			outcome: {
				kind: "ok",
				result: {
					nested: [
						null,
						true,
						-0,
						'\uFEFF\0"ř 🐾',
					],
					["__proto__"]: {
						safe: true,
					},
					["\uFEFFkey"]: "\uFEFFvalue",
				},
			},
			coreMs: 0.125,
		};
		expect(reply).toEqual(expected);
		expect(Object.prototype).not.toHaveProperty("safe");
		view.fill(0);
		expect(NativeCommandReplySchema.parse(decoded.value)).toEqual(expected);
	});

	it("rejects partial/corrupt replies and bounds nested result traversal by input bytes", () => {
		const empty = bytesFn(headerFn(), 0, 0);
		for (let size = 0; size < empty.byteLength; size++)
			expect(decodeEngineMessageFn(empty.subarray(0, size)).ok).toBe(false);
		const excessive = empty.slice();
		new DataView(excessive.buffer).setUint32(22, 0xffffffff, true);
		const unknownFlag = empty.slice();
		unknownFlag[5] = 2;
		const unknownValue = empty.slice();
		unknownValue[27] = 255;
		const invalidNumbers = [
			NaN,
			Infinity,
			-1,
			-0,
			Number.MAX_SAFE_INTEGER + 1,
		].map((value) => {
			const bytes = empty.slice();
			new DataView(bytes.buffer).setFloat64(6, value, true);
			return bytes;
		});
		for (const bytes of [
			bytesFn(empty, 0),
			excessive,
			unknownFlag,
			unknownValue,
			bytesFn(headerFn(1), 255, 0, 0),
			bytesFn(headerFn(), 0, 4, wordFn(1), 255),
			bytesFn(headerFn(), 0, 4, wordFn(0xffffffff)),
			new TextEncoder().encode('{"sequence":1,"events":[]}'),
			bytesFn(new TextEncoder().encode("SKB1"), 0, 0),
			...invalidNumbers,
		])
			expect(decodeEngineMessageFn(bytes).ok).toBe(false);
		const depth = 8192;
		const layers = new Uint8Array(depth * 5);
		for (let i = 0; i < depth; i++)
			layers.set(
				[
					5,
					1,
					0,
					0,
					0,
				],
				i * 5,
			);
		const decoded = decodeEngineMessageFn(bytesFn(headerFn(), 0, layers, 0));
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		const reply = NativeCommandReplySchema.parse(decoded.value);
		expect(reply.outcome.kind).toBe("ok");
		if (reply.outcome.kind !== "ok") return;
		let value = reply.outcome.result;
		for (let i = 0; i < depth; i++) {
			if (!Array.isArray(value) || value.length !== 1)
				throw new Error("Nested result changed");
			value = value[0];
		}
		expect(value).toBeNull();
		const generic = bytesFn(wordFn(0x32424b53), 0, layers, 0);
		const genericDecoded = decodeEngineMessageFn(generic);
		expect(genericDecoded.ok).toBe(true);
		if (!genericDecoded.ok) return;
		const encoded = encodeEngineMessageFn(genericDecoded.value);
		expect(encoded.ok).toBe(true);
		if (!encoded.ok) return;
		expect(encoded.value).toEqual(generic);
	});
});
