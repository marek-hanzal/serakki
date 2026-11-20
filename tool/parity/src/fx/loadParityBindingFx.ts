import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { loadSkb3ParityBindingFx } from "~parity/fx/loadSkb3ParityBindingFx";
import type { ParityBinding } from "~parity/type/ParityBinding";

/** The binding an engine spec names: `skb2:<addon path>` (the reference engine) or `skb3:<addon path>`. */
export const loadParityBindingFx = (spec: string): Effect.Effect<ParityBinding, unknown> => {
	const separator = spec.indexOf(":");
	const [kind, path] = [
		spec.slice(0, separator),
		spec.slice(separator + 1),
	];
	if (kind === "skb2") return loadNativeGameEngineFx(path);
	if (kind === "skb3") return loadSkb3ParityBindingFx(path);
	return Effect.fail(new Error(`Unknown engine spec: ${spec}`));
};
