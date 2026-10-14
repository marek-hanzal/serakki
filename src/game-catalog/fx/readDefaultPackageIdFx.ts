import { Effect } from "effect";
import type { GameDirectoryDescriptor } from "../type/GameDirectoryDescriptor";

export namespace readDefaultPackageIdFx {
	export interface Props {
		readonly candidates: ReadonlyArray<
			Pick<GameDirectoryDescriptor, "packageId" | "source" | "overridesBundled" | "isDefault">
		>;
	}
}

/** Selects only the host-designated default; additional bundles and their overrides are ordinary games. */
export const readDefaultPackageIdFx = Effect.fn("readDefaultPackageIdFx")(function* ({
	candidates,
}: readDefaultPackageIdFx.Props) {
	const ids = new Set(
		candidates.filter((file) => file.isDefault === true).map((file) => file.packageId),
	);
	if (ids.size > 1) return yield* Effect.fail(new Error("Expected one bundled default game."));
	return ids.values().next().value ?? null;
});
