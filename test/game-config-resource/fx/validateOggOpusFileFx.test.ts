import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

describe("Ogg/Opus resource admission", () => {
	it.effect("requires complete Opus headers, an audio packet and valid page checksums", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fileSystem.makeTempDirectoryScoped();
			const opus = path.join(root, "theme.ogg");
			const incomplete = path.join(root, "incomplete.ogg");
			const opusBytes = createTestOggOpusBytesFn();
			const audioPageOffset = opusBytes.lastIndexOf("OggS");
			const corruptAudio = Buffer.from(opusBytes);
			corruptAudio[corruptAudio.length - 1] = 0xf9;
			yield* fileSystem.writeFile(opus, opusBytes);

			expect(yield* validateOggOpusFileFx(opus, "theme")).toBe(opusBytes.byteLength);
			for (const bytes of [
				opusBytes.subarray(0, 47),
				opusBytes.subarray(0, audioPageOffset),
				corruptAudio,
			]) {
				yield* fileSystem.writeFile(incomplete, bytes);
				const rejected = yield* Effect.flip(
					validateOggOpusFileFx(incomplete, "incomplete"),
				);
				expect(rejected.message).toContain("valid Ogg/Opus");
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
