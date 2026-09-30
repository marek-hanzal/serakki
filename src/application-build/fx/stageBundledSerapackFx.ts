import type { SerapackProvenanceSchema } from "~/serapack-artifact/schema/SerapackProvenanceSchema";
import { FileSystem, Effect } from "effect";
import { join } from "node:path";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { readSerapackFileConfigFx } from "~/serapack-artifact/fx/readSerapackFileConfigFx";
import { verifySerapackFileProvenanceWithFx } from "~/serapack-artifact/fx/verifySerapackFileProvenanceFx";
import { SerapackDistributionChannel } from "~/serapack-artifact/constant/SerapackDistributionChannel";
import trustedRoot from "~/serapack-artifact/constant/trusted-root.json";
import { readSerapackArtifactNameFn } from "~/serapack-artifact/fn/readSerapackArtifactNameFn";

export namespace stageBundledSerapackFx {
	export interface Props {
		readonly source: string;
		readonly outputDirectory: string;
		readonly expectedProvenance: SerapackProvenanceSchema.Type["type"];
		readonly channel?: verifySerapackFileProvenanceWithFx.Props["channel"];
	}
}

/** Stages one admitted artifact under its metadata-owned filename, removing any previous distribution. */
export const stageBundledSerapackFx = Effect.fn("stageBundledSerapackFx")(function* ({
	source,
	outputDirectory,
	expectedProvenance,
	channel = SerapackDistributionChannel,
}: stageBundledSerapackFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.remove(outputDirectory, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(outputDirectory, {
		recursive: true,
	});
	if (expectedProvenance === "official" && channel === null) {
		return yield* Effect.fail(
			new Error("Official staging requires a configured release channel."),
		);
	}
	const pending = join(outputDirectory, ".bundle.pending");
	return yield* Effect.gen(function* () {
		yield* fileSystem.copyFile(source, pending);
		const layout = yield* readSerapackFileLayoutFx(pending);
		const config = yield* readSerapackFileConfigFx(layout);
		const provenance = yield* verifySerapackFileProvenanceWithFx({
			layout,
			channel,
			trustedRoot,
		});
		if (provenance.type !== expectedProvenance) {
			return yield* Effect.fail(
				new Error(
					`Expected ${expectedProvenance} bundled Serapack, received ${provenance.type}.`,
				),
			);
		}
		const target = join(outputDirectory, readSerapackArtifactNameFn(config.meta.id));
		yield* fileSystem.rename(pending, target);
		return target;
	}).pipe(
		Effect.ensuring(
			fileSystem
				.remove(pending, {
					force: true,
				})
				.pipe(Effect.orDie),
		),
	);
});
