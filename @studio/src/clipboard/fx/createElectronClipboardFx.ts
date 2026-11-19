import { Effect } from "effect";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import type { Clipboard } from "~studio/clipboard/service/Clipboard";

/** Resolves the native clipboard only when a write is requested. */
export const createElectronClipboardFx = Effect.fn("createElectronClipboardFx")(
	(getApiFn: () => SerakkiElectronApi.Api["clipboard"]) =>
		Effect.sync(
			() =>
				({
					writeTextFx: (text) =>
						Effect.tryPromise({
							try: () => getApiFn().writeTextFn(text),
							catch: (cause) => cause,
						}),
				}) satisfies Clipboard,
		),
);
