import { TrustedRoot } from "@sigstore/protobuf-specs";
import { getTrustedRoot } from "@sigstore/tuf";
import { Effect, FileSystem } from "effect";

export namespace updateSerapackTrustedRootFx {
	export interface Props {
		readonly output: string;
	}
}

/** Repository maintenance refreshes trust through TUF before replacing the offline snapshot. */
export const updateSerapackTrustedRootFx = Effect.fn("updateSerapackTrustedRootFx")(function* ({
	output,
}: updateSerapackTrustedRootFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const trustedRoot = yield* Effect.tryPromise({
		try: () =>
			getTrustedRoot({
				force: true,
			}),
		catch: (cause) =>
			new Error("Failed to refresh the Sigstore trusted root through TUF.", {
				cause,
			}),
	});
	yield* fileSystem.writeFileString(
		output,
		`${JSON.stringify(TrustedRoot.toJSON(trustedRoot), null, "\t")}\n`,
	);
});
