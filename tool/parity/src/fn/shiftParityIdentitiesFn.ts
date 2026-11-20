import { rewriteParityIdentitiesFn } from "~parity/fn/rewriteParityIdentitiesFn";

/**
 * The same checkpoint with every identity and the identity cursor raised by
 * `offset`: identical gameplay under different internal numbering, which parity
 * must not distinguish.
 */
export const shiftParityIdentitiesFn = (checkpoint: unknown, offset: number): unknown => {
	const shifted = rewriteParityIdentitiesFn(
		checkpoint,
		(identity) => (typeof identity === "number" && identity !== 0 ? identity + offset : identity),
		false,
	);
	const cursor: unknown =
		typeof checkpoint === "object" && checkpoint !== null
			? Reflect.get(checkpoint, "identityCursor")
			: undefined;
	return typeof shifted === "object" && shifted !== null && typeof cursor === "number"
		? {
				...shifted,
				identityCursor: cursor + offset,
			}
		: shifted;
};
