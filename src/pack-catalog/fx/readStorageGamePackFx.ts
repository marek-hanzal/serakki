import type { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { readStoragePackObjectFx } from "./readStoragePackObjectFx";
import type { StoragePackCatalog } from "../service/StoragePackCatalog";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

export namespace readStorageGamePackFx {
	export interface Props {
		readonly url: string;
		readonly s3: S3Client;
		readonly bucket: string;
		readonly prefix: string;
	}
}

/** Private storage contains packs validated before publication; reads retain compatibility and identity. */
export const readStorageGamePackFx = Effect.fn("readStorageGamePackFx")(function* ({
	url,
	s3,
	bucket,
	prefix,
}: readStorageGamePackFx.Props) {
	const bytes = yield* measureCloudOperationFx(
		"bunny.s3.pack",
		readStoragePackObjectFx(s3, bucket, `${prefix}pack.json`, 32 * 1024 * 1024, true),
	);
	if (bytes === undefined) return undefined;
	return yield* measureCloudOperationFx(
		"bunny.pack-decode",
		Effect.gen(function* () {
			const pack = yield* Effect.try(() => {
				const value: unknown = JSON.parse(
					new TextDecoder("utf-8", {
						fatal: true,
					}).decode(bytes),
				);
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: Operator-configured private storage admits only packs validated at publication; revalidating the full game here repeats the writer's work on every read.
				return value as GamePackSchema.Type;
			});
			const incompatible = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
			if (incompatible !== undefined) return yield* Effect.fail(incompatible);
			if (`${encodeGameProjectFileStemFn(pack.projectId)}/` !== prefix)
				return yield* Effect.fail(
					new Error("Pack identity differs from its storage directory."),
				);
			const hash = yield* Effect.promise(async () =>
				Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) =>
					byte.toString(16).padStart(2, "0"),
				).join(""),
			);
			return {
				pack,
				hash,
				packUrl: new URL(`${encodeURIComponent(prefix.slice(0, -1))}/pack.json`, url).href,
			} satisfies StoragePackCatalog.Pack;
		}),
	);
});
