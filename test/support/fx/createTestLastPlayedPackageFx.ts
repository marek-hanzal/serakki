import { Effect } from "effect";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
import type { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** Provides callback last-package persistence to higher-level Game scenarios. */
export const createTestLastPlayedPackageFx = Effect.fn("createTestLastPlayedPackageFx")(
	(
		readApiFn: () => {
			readLastPackageIdFn: () => Promise<string | null>;
			writeLastPackageIdFn: (id: string) => Promise<void>;
		},
	) =>
		Effect.succeed({
			readFx: Effect.tryPromise({
				try: async () => {
					const packageId = await readApiFn().readLastPackageIdFn();
					return packageId === null ? null : OpaqueIdSchema.parse(packageId);
				},
				catch: () => new LastPackageIdError(),
			}),
			writeFx: (packageId) =>
				Effect.tryPromise({
					try: () => readApiFn().writeLastPackageIdFn(packageId),
					catch: () => new LastPackageIdError(),
				}),
		} satisfies LastPlayedPackage),
);
