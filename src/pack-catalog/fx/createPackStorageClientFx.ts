import { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import type { CatalogStorageSchema } from "../schema/CatalogStorageSchema";

/** Pack readers and operator publication share one scoped Bunny S3 transport configuration. */
export const createPackStorageClientFx = (source: CatalogStorageSchema.Type[number]) =>
	Effect.acquireRelease(
		Effect.sync(
			() =>
				new S3Client({
					endpoint: source.endpoint,
					region: source.region,
					forcePathStyle: true,
					maxAttempts: 1,
					credentials: {
						accessKeyId: source.bucket,
						secretAccessKey: source.key,
					},
				}),
		),
		(client) => Effect.sync(() => client.destroy()),
	);
