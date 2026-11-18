import { Effect } from "effect";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** Reads the host-selected last successfully bootstrapped package. */
export const readLastPackageIdFx = Effect.fn("readLastPackageIdFx")(function* () {
	const preference = yield* LastPlayedPackage;
	return yield* preference.readFx;
});
