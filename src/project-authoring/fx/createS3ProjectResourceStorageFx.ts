import { createHash } from "node:crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Clock, Effect } from "effect";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { ProjectResourceStorageError } from "../error/ProjectResourceStorageError";

/** Generated media uses content-addressed private objects; external locations retain their exact URL. */
export const createS3ProjectResourceStorageFx = Effect.fn("createS3ProjectResourceStorageFx")(
	({
		endpoint,
		region,
		bucket,
		accessKeyId,
		secretAccessKey,
	}: createS3ProjectResourceStorageFx.Props) =>
		Effect.sync(() => {
			const s3 = new S3Client({
				endpoint,
				region,
				forcePathStyle: true,
				maxAttempts: 1,
				credentials: {
					accessKeyId: accessKeyId ?? "",
					secretAccessKey: secretAccessKey ?? "",
				},
			});
			return {
				publishFx: (resource) =>
					Effect.tryPromise({
						try: async (signal) => {
							if (!bucket || !endpoint || !accessKeyId || !secretAccessKey)
								throw new Error(
									"S3 storage is required to create generated project resources.",
								);
							const hash = createHash("sha256").update(resource.bytes).digest("hex");
							const key = `generated/${hash}.${resource.type === "artwork" || resource.type === "image" ? "avif" : "ogg"}`;
							await s3.send(
								new PutObjectCommand({
									Bucket: bucket,
									Key: key,
									Body: resource.bytes,
									ContentType: readResourceContentTypeFn(resource.type),
								}),
								{
									abortSignal: AbortSignal.any([
										signal,
										AbortSignal.timeout(10_000),
									]),
								},
							);
							return `s3:${key}`;
						},
						catch: (cause) =>
							new ProjectResourceStorageError({
								operation: "publish",
								cause,
							}),
					}),
				resolveUrlFx: (location) =>
					Effect.gen(function* () {
						if (!location.startsWith("s3:")) return location;
						const now = yield* Clock.currentTimeMillis;
						return yield* Effect.tryPromise({
							try: () =>
								getSignedUrl(
									s3,
									new GetObjectCommand({
										Bucket: bucket,
										Key: location.slice(3),
									}),
									{
										expiresIn: 3600,
										signingDate: new Date(now),
									},
								),
							catch: (cause) =>
								new ProjectResourceStorageError({
									operation: "resolve",
									cause,
								}),
						});
					}),
			} satisfies createS3ProjectResourceStorageFx.Storage;
		}),
);

export namespace createS3ProjectResourceStorageFx {
	export interface Props {
		readonly endpoint: string | undefined;
		readonly region: string;
		readonly bucket: string | undefined;
		readonly accessKeyId: string | undefined;
		readonly secretAccessKey: string | undefined;
	}
	export interface Storage {
		readonly publishFx: (
			resource: ResourceSchema.Type,
		) => Effect.Effect<string, ProjectResourceStorageError>;
		readonly resolveUrlFx: (
			location: string,
		) => Effect.Effect<string, ProjectResourceStorageError>;
	}
}
