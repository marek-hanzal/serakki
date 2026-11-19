import { readFile } from "node:fs/promises";
import { Effect } from "effect";

/** Catalog cards display the prepared AVIF without acquiring image codecs or workers. */
export const readVisualIconFx = Effect.fn("readVisualIconFx")((path: string) =>
	Effect.tryPromise({
		try: async (signal) =>
			`data:image/avif;base64,${(
				await readFile(path, {
					signal,
				})
			).toString("base64")}`,
		catch: (cause) => cause,
	}),
);
