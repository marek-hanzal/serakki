import { Effect } from "effect";
import { acquireArtworkDecodeFx } from "./acquireArtworkDecodeFx";

/** Subscribe before native capture can start decoding, without admitting offscreen downloads. */
export const watchArtworkDecodeFx = Effect.fn("watchArtworkDecodeFx")(
	(image: HTMLImageElement, onDecodedFn: () => void) =>
		Effect.gen(function* () {
			const state = yield* acquireArtworkDecodeFx(image);
			if (state.ready) onDecodedFn();
			else state.listeners.add(onDecodedFn);
			return () => {
				state.listeners.delete(onDecodedFn);
			};
		}),
);
