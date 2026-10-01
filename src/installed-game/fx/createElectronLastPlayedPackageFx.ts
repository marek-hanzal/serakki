import { Effect } from "effect";
import { LastPackageIdSchema } from "~electron/contract/launcher/LastPackageIdSchema";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
import type { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** Validates native last-package reads and preserves their typed transport failure. */
export const createElectronLastPlayedPackageFx = Effect.fn("createElectronLastPlayedPackageFx")(
	(readApiFn: () => Window["serakki"]["launcher"]) =>
		Effect.succeed({
			readFx: Effect.tryPromise({
				try: async () => {
					const packageId = await readApiFn().readLastPackageIdFn();
					return packageId === null ? null : LastPackageIdSchema.parse(packageId);
				},
				catch: (cause) =>
					new LastPackageIdError({
						operation: "read",
						cause,
					}),
			}),
			writeFx: (packageId) =>
				Effect.tryPromise({
					try: () => readApiFn().writeLastPackageIdFn(packageId),
					catch: (cause) =>
						new LastPackageIdError({
							operation: "write",
							cause,
						}),
				}),
		} satisfies LastPlayedPackage),
);
