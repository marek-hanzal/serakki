import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { expect, it } from "vitest";

import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";

it("rejects unaddressed bytes beyond the declared Serapack payload", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const directory = yield* fileSystem.makeTempDirectoryScoped();
				const serapackPath = path.join(directory, "game.serapack");
				const bytes = createTestSerapack();
				yield* fileSystem.writeFile(serapackPath, bytes);
				expect((yield* readSerapackFileLayoutFx(serapackPath)).size).toBe(bytes.byteLength);
				const trailingBytes = new Uint8Array(bytes.byteLength + 1);
				trailingBytes.set(bytes);
				yield* fileSystem.writeFile(serapackPath, trailingBytes);
				const result = yield* Effect.result(readSerapackFileLayoutFx(serapackPath));
				expect(result).toMatchObject({
					_tag: "Failure",
					failure: new Error("Invalid Serapack: trailing 1 bytes."),
				});
			}),
		).pipe(Effect.provide(NodeServices.layer)),
	);
});
