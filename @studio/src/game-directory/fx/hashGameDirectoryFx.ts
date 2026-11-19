import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { Effect } from "effect";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";

/** Explicit artifact verification reads declared media; ordinary Game loading reads only the pack. */
export const hashGameDirectoryFx = Effect.fn("hashGameDirectoryFx")(function* (input: string) {
	const directory = yield* readGameDirectoryFx({
		input,
	});
	for (const resource of directory.resources) {
		yield* Effect.tryPromise({
			try: async (signal) => {
				const hash = createHash("sha256");
				let size = 0;
				for await (const chunk of createReadStream(resource.path, {
					signal,
				})) {
					hash.update(chunk);
					size += chunk.length;
				}
				if (size !== resource.size || hash.digest("hex") !== resource.version)
					throw new Error(`Built resource ${resource.uid} differs from its pack.`);
			},
			catch: (cause) =>
				cause instanceof Error
					? cause
					: new Error("Could not verify game media.", {
							cause,
						}),
		});
	}
	return directory.contentHash;
});
