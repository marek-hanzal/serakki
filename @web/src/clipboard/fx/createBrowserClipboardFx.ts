import { Effect } from "effect";
import type { Clipboard } from "~studio/clipboard/service/Clipboard";

export const createBrowserClipboardFx = Effect.succeed({
	writeTextFx: (text) =>
		Effect.tryPromise({
			try: () => navigator.clipboard.writeText(text),
			catch: (cause) => cause,
		}),
} satisfies Clipboard);
