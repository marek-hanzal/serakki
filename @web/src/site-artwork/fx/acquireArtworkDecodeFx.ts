import { Effect } from "effect";

export namespace acquireArtworkDecodeFx {
	export type State = {
		pending?: Promise<void>;
		ready: boolean;
		readonly listeners: Set<() => void>;
	};
}
// ArtworkImage keys replacements by source; each element owns one immutable decode lifetime.
const decoding = new WeakMap<HTMLImageElement, acquireArtworkDecodeFx.State>();
export const acquireArtworkDecodeFx = Effect.fn("acquireDecodeFx")((image: HTMLImageElement) =>
	Effect.sync(() => {
		const current = decoding.get(image);
		if (current) return current;
		const state: acquireArtworkDecodeFx.State = {
			ready: false,
			listeners: new Set(),
		};
		decoding.set(image, state);
		return state;
	}),
);
