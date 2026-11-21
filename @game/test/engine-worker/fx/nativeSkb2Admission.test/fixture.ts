import { Skb2 } from "~/engine-worker/constant/Skb2";

const { ValueTag: Tag } = Skb2;
const valueFn = (...body: readonly number[]) =>
	Uint8Array.from([
		0x53,
		0x4b,
		0x42,
		0x32,
		Skb2.MessageKind.Value,
		...body,
	]);
const wordFn = (value: number) => {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, value, true);
	return [
		...bytes,
	];
};
const numberFn = (value: number) => {
	const bytes = new Uint8Array(8);
	new DataView(bytes.buffer).setFloat64(0, value, true);
	return [
		...bytes,
	];
};
const withByteFn = (bytes: Uint8Array, at: number, value: number) => {
	const changed = bytes.slice();
	changed[at] = value;
	return changed;
};

/** Named byte inputs the native SKB2 reader must refuse before any operation decoding. */
export const createMalformedInputsFn = (
	encodeFn: (value: unknown) => Uint8Array,
): readonly (readonly [
	string,
	Uint8Array,
])[] => {
	// The complete acknowledgement is accepted; every corruption below derives from it or names its own bytes.
	const acknowledge = encodeFn({
		op: Skb2.Command["game.acknowledgeEntry"],
		payload: {},
	});
	const everyTag = encodeFn([
		null,
		false,
		true,
		-0,
		"š",
		{
			x: [],
		},
	]);
	return [
		...[
			acknowledge,
			everyTag,
		].flatMap((source) =>
			Array.from(
				{
					length: source.length,
				},
				(_, size) =>
					[
						`${source.length}-byte value cut to ${size}`,
						source.slice(0, size),
					] as const,
			),
		),
		[
			"trailing byte",
			Uint8Array.from([
				...acknowledge,
				0,
			]),
		],
		[
			"JSON text",
			new TextEncoder().encode('{"op":"game.start"}'),
		],
		[
			"SKB1 magic",
			withByteFn(acknowledge, 3, 0x31),
		],
		[
			"reply kind as input",
			withByteFn(acknowledge, 4, Skb2.MessageKind.CommandReply),
		],
		[
			"unknown kind",
			withByteFn(acknowledge, 4, 2),
		],
		[
			"unknown value tag",
			valueFn(7),
		],
		...[
			Tag.String,
			Tag.Array,
			Tag.Object,
		].map(
			(tag) =>
				[
					`tag ${tag} count 0xFFFFFFFF`,
					valueFn(tag, ...wordFn(0xffff_ffff)),
				] as const,
		),
		[
			"overlong UTF-8",
			valueFn(Tag.String, ...wordFn(2), 0xc0, 0xaf),
		],
		[
			"UTF-8 encoded surrogate",
			valueFn(Tag.String, ...wordFn(3), 0xed, 0xa0, 0x80),
		],
		[
			"code point above U+10FFFF",
			valueFn(Tag.String, ...wordFn(4), 0xf4, 0x90, 0x80, 0x80),
		],
		[
			"overlong UTF-8 object key",
			valueFn(Tag.Object, ...wordFn(1), ...wordFn(2), 0xc0, 0xaf, Tag.Null),
		],
		...[
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
		].map(
			(value) =>
				[
					`F64 ${value}`,
					valueFn(Tag.Number, ...numberFn(value)),
				] as const,
		),
	];
};
