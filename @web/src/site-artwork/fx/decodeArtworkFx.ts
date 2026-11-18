import { Effect } from "effect";
import { acquireArtworkDecodeFx } from "./acquireArtworkDecodeFx";

export const decodeArtworkFx = Effect.fn("decodeArtworkFx")((image: HTMLImageElement) =>
	Effect.gen(function* () {
		const state = yield* acquireArtworkDecodeFx(image);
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
