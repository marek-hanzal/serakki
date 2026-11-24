// long-file: 376 lines; byte-level SKB3 codec proofs share wire fixtures for admission and exact decoded values per docs/skb3.md.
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
const textFn = (value: string) => {
	const bytes = new TextEncoder().encode(value);
	return bytesFn(varintFn(bytes.byteLength), bytes);
};
const magic = Uint8Array.from([0x53, 0x4b, 0x42, 0x33]);
const cmdHeaderFn = (op: number, events = 0) =>
	bytesFn(
		magic,
		Skb3.MessageKind.Command,
		varintFn(op),
		varintFn(Number.MAX_SAFE_INTEGER),
		varintFn(Number.MAX_SAFE_INTEGER),
		varintFn(events),
	);

describe("C++ SKB3 binary message bytes", () => {
	it("encodes Artwork at its fixed Construct position and reconstructs the host object", () => {
		const construct = {
			config: {
				items: {
					1: {
						uid: 1,
						ui: "detail",
						trigger: "open",
						artwork: {
							materialUid: 50,
						},
					},
				},
				spaces: [
					{
						uid: 10,
						width: 1,
						height: 1,
					},
				],
				start: {
					timeOfDayMs: -0,
					currentSpaceUid: 10,
					initialSpaceUids: [
						10,
					],
				},
			},
			preferences: {
				simpleMode: false,
			},
			initial: {
				kind: "new",
				random: [
					1,
					2,
					3,
					4,
				],
			},
		};
		const { Absent, Array: ArrayTag, Integer, String: StringTag } = Skb3.ValueTag;
		const absence = (count: number) => new Uint8Array(count).fill(Absent);
		const encoded = encodeEngineMessageFn(construct);
		expect(encoded.ok).toBe(true);
		if (!encoded.ok) return;
		expect(encoded.value).toEqual(
			bytesFn(
				magic,
				Skb3.MessageKind.Construct,
				ArrayTag,
				7,
				absence(4),
				ArrayTag,
				1,
				ArrayTag,
				2,
				Integer,
				2,
				ArrayTag,
				10,
				Integer,
				2,
				StringTag,
				textFn("detail"),
				StringTag,
				textFn("open"),
				ArrayTag,
				2,
				Integer,
				100,
				Absent,
				absence(6),
				ArrayTag,
				1,
				ArrayTag,
				6,
				Integer,
				20,
				Integer,
				2,
				Integer,
				2,
				absence(3),
				ArrayTag,
				3,
				Integer,
				0,
				Integer,
				20,
				ArrayTag,
				1,
				Integer,
				20,
				0,
				0,
				1,
				2,
				3,
				4,
			),
		);
		const padded = bytesFn(255, encoded.value, 255);
		const view = padded.subarray(1, padded.byteLength - 1);
		const decoded = decodeEngineMessageFn(view, Skb3.MessageKind.Construct);
		view.fill(0);
		construct.config.start.timeOfDayMs = 0;
		expect(decoded).toEqual({
			ok: true,
			value: construct,
		});
	});

	it("rejects a fractional value in Construct.config", () => {
		const construct = {
			config: { start: { timeOfDayMs: 1 } },
			preferences: { simpleMode: false },
			initial: { kind: "new", random: [1, 2, 3, 4] },
		};
		expect(encodeEngineMessageFn(construct).ok).toBe(true);
		construct.config.start.timeOfDayMs = 0.5;
		expect(encodeEngineMessageFn(construct).ok).toBe(false);
	});

	it("rejects legacy keyed values and malformed positional Construct payloads", () => {
		const encodeConstructFn = (config: unknown) => encodeEngineMessageFn({
			config,
			preferences: { simpleMode: false },
			initial: { kind: "new", random: [1, 2, 3, 4] },
		});
		let reads = 0;
		const config = Object.defineProperty({}, "start", {
			enumerable: true,
			get: () => {
				reads++;
				return {};
			},
		});
		const not = Object.defineProperty([false], 0, {
			get: () => {
				reads++;
				return false;
			},
		});
		const root = { type: "has-counter", counterUid: 1, not };
		expect(encodeConstructFn(config).ok).toBe(false);
		expect(encodeConstructFn({ items: { 1: { uid: 1, conditions: [{ uid: 2, root }] } } }).ok).toBe(false);
		const sparse = new Array<number>(2);
		sparse[1] = 10;
		expect(encodeConstructFn({ start: { initialSpaceUids: sparse } }).ok).toBe(false);
		expect(reads).toBe(0);
		expect(
			encodeEngineMessageFn({
				value: 1,
			}).ok,
		).toBe(false);

		const constructFn = (...body: readonly (number | Uint8Array)[]) =>
			bytesFn(magic, Skb3.MessageKind.Construct, ...body, 0, 0, 1, 2, 3, 4);
		const keyed = bytesFn(6, 1, textFn("materialUid"), Skb3.ValueTag.Integer, 100);
		expect(decodeEngineMessageFn(bytesFn(magic, 7, keyed)).ok).toBe(false);
		for (const bytes of [
			constructFn(keyed),
			constructFn(255),
			constructFn(Skb3.ValueTag.Array, varintFn(0xffffffff)),
			constructFn(Skb3.ValueTag.Integer, 0x80, 0x00),
			constructFn(Skb3.ValueTag.Integer, varintFn(2 ** 54)),
			constructFn(Skb3.ValueTag.Integer, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x1f),
			constructFn(Skb3.ValueTag.Array, 0x80, 0x00),
			constructFn(Skb3.ValueTag.String, varintFn(1), 255),
			constructFn(Skb3.ValueTag.String, varintFn(2), 0xc0, 0xaf),
			constructFn(Skb3.ValueTag.String, varintFn(3), 0xed, 0xa0, 0x80),
			constructFn(Skb3.ValueTag.String, varintFn(0xffffffff)),
		])
			expect(decodeEngineMessageFn(bytes, Skb3.MessageKind.Construct).ok).toBe(false);
		const complete = constructFn(
			Skb3.ValueTag.Array,
			7,
			new Uint8Array(7).fill(Skb3.ValueTag.Absent),
		);
		for (let size = 0; size < complete.byteLength; size++)
			expect(
				decodeEngineMessageFn(complete.subarray(0, size), Skb3.MessageKind.Construct).ok,
			).toBe(false);
	});

	it("preserves exact numeric/owned values in SKB3 command replies at a sliced byte boundary", () => {
		const op = Skb3.Command["simulation.advance"];
		expect(encodeEngineMessageFn({ op, payload: { steps: 1 } })).toEqual({
			ok: true,
			value: bytesFn(magic, Skb3.MessageKind.Command, op, 1),
		});
		const source = bytesFn(
			cmdHeaderFn(op, 3),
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
		};
		expect(reply).toEqual(expected);
		view.fill(0);
		expect(NativeCommandReplySchema.parse(decoded.value)).toEqual(expected);
	});

	it("rejects partial or corrupt replies and transports deep Condition groups iteratively", () => {
		const empty = bytesFn(cmdHeaderFn(Skb3.Command["game.start"]), 0);
		for (let size = 0; size < empty.byteLength; size++)
			expect(decodeEngineMessageFn(empty.subarray(0, size)).ok).toBe(false);
		for (const bytes of [
			bytesFn(empty, 0),
			bytesFn(cmdHeaderFn(Skb3.Command["game.start"]), 2),
			bytesFn(cmdHeaderFn(Skb3.Command["game.start"], 1), 255, 0),
			new TextEncoder().encode('{"sequence":1,"events":[]}'),
			bytesFn(new TextEncoder().encode("SKB2"), 1, 0),
		])
			expect(decodeEngineMessageFn(bytes).ok).toBe(false);

		let root: unknown = {
			type: "has-counter",
			counterUid: 1,
		};
		for (let index = 0; index < 8192; index++) {
			root = {
				type: "group",
				uid: 100 + index,
				operator: "and",
				children: [
					root,
				],
			};
		}
		const construct = {
			config: {
				items: {
					1: {
						uid: 1,
						conditions: [
							{
								uid: 2,
								root,
							},
						],
					},
				},
			},
			preferences: {
				simpleMode: false,
			},
			initial: {
				kind: "new",
				random: [
					1,
					2,
					3,
					4,
				],
			},
		};
		const encoded = encodeEngineMessageFn(construct);
		expect(encoded.ok).toBe(true);
		if (!encoded.ok) return;
		const decoded = decodeEngineMessageFn(encoded.value, Skb3.MessageKind.Construct);
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		expect(encodeEngineMessageFn(decoded.value)).toEqual(encoded);
	});
});
