import type { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { admitGamePackFx } from "~/game-pack/fx/admitGamePackFx";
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

/** One current pack is admitted independently of other storage directories or discovery metadata. */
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
		"bunny.pack-validate",
		Effect.gen(function* () {
			const pack = yield* Effect.try(() =>
				GamePackSchema.parse(
					JSON.parse(
						new TextDecoder("utf-8", {
							fatal: true,
						}).decode(bytes),
					),
				),
			);
			if (`${encodeGameProjectFileStemFn(pack.projectId)}/` !== prefix)
				return yield* Effect.fail(
					new Error("Pack identity differs from its storage directory."),
				);
			yield* admitGamePackFx(pack);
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
