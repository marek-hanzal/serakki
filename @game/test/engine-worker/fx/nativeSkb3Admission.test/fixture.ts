import { Skb3 } from "~/engine-worker/constant/Skb3";

const magic = [0x53, 0x4b, 0x42, 0x33] as const;
const commandFn = (...body: readonly number[]) =>
	Uint8Array.from([...magic, Skb3.MessageKind.Command, ...body]);
const numberFn = (value: number) => {
	const bytes = new Uint8Array(8);
	new DataView(bytes.buffer).setFloat64(0, value, true);
	return [...bytes];
};
const withByteFn = (bytes: Uint8Array, at: number, value: number) => {
	const changed = bytes.slice();
	changed[at] = value;
	return changed;
};

/** Named byte inputs the native SKB3 command reader must refuse before dispatch. */
export const createMalformedCommandInputsFn = (
	encodeFn: (value: unknown) => Uint8Array,
): readonly (readonly [string, Uint8Array])[] => {
	const acknowledge = encodeFn({
		op: Skb3.Command["game.acknowledgeEntry"],
		payload: {},
	});
	const advance = encodeFn({
		op: Skb3.Command["simulation.advance"],
		payload: { steps: 1 },
	});
	return [
		...[acknowledge, advance].flatMap((source) =>
			Array.from(
				{ length: source.length },
				(_, size) => [`${source.length}-byte command cut to ${size}`, source.slice(0, size)] as const,
			),
		),
		["trailing byte", Uint8Array.from([...acknowledge, 0])],
		["JSON text", new TextEncoder().encode('{"op":"game.start"}')],
		["SKB2 magic", withByteFn(acknowledge, 3, 0x32)],
		["query kind as command", withByteFn(acknowledge, 4, Skb3.MessageKind.Query)],
		["value kind as command", withByteFn(acknowledge, 4, Skb3.MessageKind.Value)],
		["unknown kind", withByteFn(acknowledge, 4, 8)],
		["invalid command flag", withByteFn(acknowledge, 5, 2)],
		["non-minimal varint op", commandFn(0, 0x82, 0x00)],
		["non-minimal varint steps", commandFn(0, Skb3.Command["simulation.advance"], 0x81, 0x00)],
		["non-canonical long f64", commandFn(0, Skb3.Command["cheat.setWorldTime"], 1, ...numberFn(1.5))],
		["negative zero long f64", commandFn(0, Skb3.Command["cheat.setWorldTime"], 1, ...numberFn(-0))],
		["NaN long f64", commandFn(0, Skb3.Command["cheat.setWorldTime"], 1, ...numberFn(Number.NaN))],
		["+Infinity long f64", commandFn(0, Skb3.Command["cheat.setWorldTime"], 1, ...numberFn(Number.POSITIVE_INFINITY))],
		["-Infinity long f64", commandFn(0, Skb3.Command["cheat.setWorldTime"], 1, ...numberFn(Number.NEGATIVE_INFINITY))],
	];
};
