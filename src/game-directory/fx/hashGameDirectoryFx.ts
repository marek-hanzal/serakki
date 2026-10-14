import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Effect, Path } from "effect";
import { collectSourceFilesFx } from "~/game-config-source/fx/collectSourceFilesFx";

/** Exact source identity ignores authoring extras, caches, and nested build output. */
export const hashGameDirectoryFx = Effect.fn("hashGameDirectoryFx")(function* (input: string) {
	const path = yield* Path.Path;
	const files = yield* collectSourceFilesFx({
		input,
	});
	const relatives = [
		"project.json",
		"schema.json",
		...files.json.map((file) => path.relative(files.root, file)),
		...files.resourceMetadata.map((file) => path.relative(files.root, file)),
		...files.resources.map(({ path: file }) => path.relative(files.root, file)),
	]
		.map((file) => file.replaceAll("\\", "/"))
		.sort();
	return yield* Effect.tryPromise({
		try: async () => {
			const hash = createHash("sha256");
			for (const relative of relatives) {
				const source = path.join(files.root, relative);
				hash.update(relative)
					.update("\0")
					.update(String((await stat(source)).size))
					.update("\0");
				for await (const chunk of createReadStream(source)) hash.update(chunk);
			}
			return hash.digest("hex");
		},
		catch: (cause) => cause,
	});
});
