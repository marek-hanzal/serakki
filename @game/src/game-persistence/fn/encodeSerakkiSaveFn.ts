import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { SerakkiSaveSchema } from "~/game-persistence/schema/SerakkiSaveSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";

interface Props {
	readonly version: GameVersionSchema.Type;
	readonly checkpoint: CheckpointSchema.Type;
}

/** Wraps the engine's durable checkpoint with its compatibility provenance. */
export const encodeSerakkiSaveFn = ({ version, checkpoint }: Props) =>
	new TextEncoder().encode(
		JSON.stringify({
			version,
			serakki: SerakkiAppVersion,
			checkpoint,
		} satisfies SerakkiSaveSchema.Type),
	);
