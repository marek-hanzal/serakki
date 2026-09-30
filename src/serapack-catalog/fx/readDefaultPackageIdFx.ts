import { Effect } from "effect";
import { createElectronSerapackStorageFx } from "./createElectronSerapackStorageFx";
import type { SerapackDescriptor } from "../type/SerapackDescriptor";

export namespace readDefaultPackageIdFx {
	export interface Props {
		readonly candidates?: ReadonlyArray<
			Pick<SerapackDescriptor, "packageId" | "source" | "overridesBundled">
		>;
	}
}

/** Default identity belongs to the admitted bundled archive, including a user override of that identity. */
export const readDefaultPackageIdFx = Effect.fn("readDefaultPackageIdFx")(function* ({
	candidates,
}: readDefaultPackageIdFx.Props = {}) {
	let admitted = candidates;
	if (admitted === undefined) {
		const storage = yield* createElectronSerapackStorageFx();
		admitted = yield* storage.listFx;
	}
	const ids = new Set(
		admitted
			.filter((file) => file.source === "bundled" || file.overridesBundled)
			.map((file) => file.packageId),
	);
	if (ids.size > 1) return yield* Effect.fail(new Error("Expected one bundled default game."));
	return ids.values().next().value ?? null;
});
