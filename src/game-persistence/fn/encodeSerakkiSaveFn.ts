import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { SerakkiSaveSchema } from "~/game-persistence/schema/SerakkiSaveSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";

interface Props {
	readonly version: GameVersionSchema.Type;
	readonly checkpoint: CheckpointSchema.Type;
}

/** Encodes one complete canonical gameplay state with its compatibility provenance. */
export const encodeSerakkiSaveFn = ({ version, checkpoint }: Props) =>
	new TextEncoder().encode(
		JSON.stringify({
			version,
			serakki: SerakkiAppVersion,
			checkpoint: readSavableCheckpointFn(checkpoint),
		} satisfies SerakkiSaveSchema.Type),
	);
