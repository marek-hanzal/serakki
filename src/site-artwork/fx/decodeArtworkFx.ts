import { Effect } from "effect";

type Decode = {
	pending?: Promise<void>;
	ready: boolean;
	readonly listeners: Set<() => void>;
};
// ArtworkImage keys replacements by source; each element owns one immutable decode lifetime.
const decoding = new WeakMap<HTMLImageElement, Decode>();
const acquireDecodeFx = Effect.fn("acquireDecodeFx")((image: HTMLImageElement) =>
	Effect.sync(() => {
		const current = decoding.get(image);
		if (current) return current;
		const state: Decode = {
			ready: false,
			listeners: new Set(),
		};
		decoding.set(image, state);
		return state;
	}),
);

/** Subscribe before native capture can start decoding, without admitting offscreen downloads. */
export const watchArtworkDecodeFx = Effect.fn("watchArtworkDecodeFx")(
	(image: HTMLImageElement, onDecodedFn: () => void) =>
		Effect.gen(function* () {
			const state = yield* acquireDecodeFx(image);
			if (state.ready) onDecodedFn();
			else state.listeners.add(onDecodedFn);
			return () => {
				state.listeners.delete(onDecodedFn);
			};
		}),
);

export const decodeArtworkFx = Effect.fn("decodeArtworkFx")((image: HTMLImageElement) =>
	Effect.gen(function* () {
		const state = yield* acquireDecodeFx(image);
		return yield* Effect.tryPromise(() => {
			state.pending ??= image.decode().then(() => {
				state.ready = true;
				// Queue every reveal before acknowledging decode to the native transition.
				for (const onDecodedFn of state.listeners) onDecodedFn();
			});
			return state.pending;
		});
	}),
);
