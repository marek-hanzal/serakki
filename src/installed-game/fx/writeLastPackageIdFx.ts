import { Effect } from "effect";
import type { LastPackageIdSchema } from "~electron/contract/launcher/LastPackageIdSchema";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** Persists one successful bootstrap through the host-selected launcher preference. */
export const writeLastPackageIdFx = Effect.fn("writeLastPackageIdFx")(function* (
	packageId: LastPackageIdSchema.Type,
) {
	const preference = yield* LastPlayedPackage;
	yield* preference.writeFx(packageId);
});
