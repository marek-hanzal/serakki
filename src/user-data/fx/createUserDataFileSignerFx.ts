import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	type S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Clock, Effect } from "effect";
import { match } from "ts-pattern";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { readUserDataPrefixFn } from "~/user-data/fn/readUserDataPrefixFn";
import { isReusableUserFileRequestFn } from "~/user-data/fn/isReusableUserFileRequestFn";
import type { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";

const readGrantLifetimeFn = (request: RemoteFileRequestSchema.Type): number => {
	if (isReusableUserFileRequestFn(request)) return 3600;
	if (
		request.action === "write" &&
		/^editor\/projects\/[^/]+\/(?:(?:artwork|image)\/[^/]+\.avif|(?:music|sfx)\/[^/]+\.ogg)$/.test(
			request.path,
		)
	)
		return 1800;
	return 300;
};

/** Public startup remains available without storage; signing fails before any data access. */
export const createUserDataFileSignerFx = Effect.fn("createUserDataFileSignerFx")(function* (
	configuration:
		| {
				readonly client: S3Client;
				readonly bucket: string;
		  }
		| undefined,
) {
	const signer: UserDataFileSigner = {
		signFx: Effect.fn("signUserDataFileFx")(function* (userId, input) {
			const now = yield* Clock.currentTimeMillis;
			return yield* Effect.tryPromise(async () => {
				if (configuration === undefined)
					throw new Error("User file storage is unavailable.");
				const prefix = readUserDataPrefixFn(userId);
				if (prefix === undefined) throw new Error("Invalid account storage identity.");
				const request = RemoteFileRequestSchema.parse(input);
				const reusable = isReusableUserFileRequestFn(request);
				const object = {
					Bucket: configuration.bucket,
					Key: `${prefix}${request.path}`,
				};
				if (new TextEncoder().encode(object.Key).byteLength > 1024)
					throw new Error("Account file key exceeds the S3 byte limit.");
				const options = {
					expiresIn: readGrantLifetimeFn(request),
					signingDate: new Date(now),
				};
				const url = await match(request)
					.with(
						{
							action: "read",
						},
						() =>
							getSignedUrl(
								configuration.client,
								new GetObjectCommand(object),
								options,
							),
					)
					.with(
						{
							action: "write",
						},
						(write) =>
							getSignedUrl(
								configuration.client,
								new PutObjectCommand({
									...object,
									ContentType: write.contentType,
									ContentLength: reusable ? undefined : write.size,
								}),
								{
									...options,
									signableHeaders: new Set([
										...(reusable
											? []
											: [
													"content-length",
												]),
										...(write.contentType === undefined
											? []
											: [
													"content-type",
												]),
									]),
								},
							),
					)
					.with(
						{
							action: "remove",
						},
						() =>
							getSignedUrl(
								configuration.client,
								new DeleteObjectCommand(object),
								options,
							),
					)
					.with(
						{
							action: "stat",
						},
						() =>
							getSignedUrl(
								configuration.client,
								new HeadObjectCommand(object),
								options,
							),
					)
					.with(
						{
							action: "list",
						},
						(list) =>
							getSignedUrl(
								configuration.client,
								new ListObjectsV2Command({
									Bucket: configuration.bucket,
									Prefix: object.Key,
									ContinuationToken: list.continuationToken,
								}),
								options,
							),
					)
					.exhaustive();
				const method = match(request.action)
					.with("read", "list", () => "GET" as const)
					.with("write", () => "PUT" as const)
					.with("remove", () => "DELETE" as const)
					.with("stat", () => "HEAD" as const)
					.exhaustive();
				return {
					url,
					method,
					prefix,
					expiresAt: Math.floor(now / 1000) + options.expiresIn,
				};
			});
		}),
	};
	return signer;
});
