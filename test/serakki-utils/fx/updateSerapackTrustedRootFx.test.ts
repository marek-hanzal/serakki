import * as NodeServices from "@effect/platform-node/NodeServices";
import { getTrustedRoot } from "@sigstore/tuf";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it, vi } from "vitest";

import { updateSerapackTrustedRootFx } from "~/serakki-utils/fx/updateSerapackTrustedRootFx";

vi.mock("@sigstore/tuf", () => ({
	getTrustedRoot: vi.fn(),
}));

describe("repository trusted-root maintenance", () => {
	it("preserves the offline trust snapshot when authenticated TUF refresh fails", async () => {
		vi.mocked(getTrustedRoot).mockRejectedValueOnce(new Error("TUF metadata rejected"));
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fileSystem = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const directory = yield* fileSystem.makeTempDirectoryScoped();
					const output = path.join(directory, "trusted-root.json");
					yield* fileSystem.writeFileString(output, "existing offline trust");

					const result = yield* Effect.result(
						updateSerapackTrustedRootFx({
							output,
						}),
					);

					expect(result._tag).toBe("Failure");
					expect(yield* fileSystem.readFileString(output)).toBe("existing offline trust");
				}),
			).pipe(Effect.provide(NodeServices.layer)),
		);
	});
});
