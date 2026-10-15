import { Effect } from "effect";
import { IdSchema } from "~/game-value/schema/IdSchema";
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
					return packageId === null ? null : IdSchema.parse(packageId);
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
