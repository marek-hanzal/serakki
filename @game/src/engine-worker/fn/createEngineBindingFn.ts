import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";

/** Pairs one host's engine constructor with the single SKB3 codec; codec diagnostics throw at the call. */
export const createEngineBindingFn = (createFn: EngineBinding["createFn"]): EngineBinding => ({
	createFn,
	encodeFn: (value) => {
		const result = encodeEngineMessageFn(value);
		if (!result.ok) throw new Error(result.diagnostic);
		return result.value;
	},
	decodeFn: (bytes) => {
		const result = decodeEngineMessageFn(bytes);
		if (!result.ok) throw new Error(result.diagnostic);
		return result.value;
	},
});
