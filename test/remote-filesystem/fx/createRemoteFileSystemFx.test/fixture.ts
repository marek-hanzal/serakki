import { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";

import { expect, vi } from "vitest";

export const createFixtureFn = async (dataFetchFn: typeof fetch) => {
	const client = new S3Client({
		endpoint: "https://de-s3.storage.example.test",
		region: "de",
		forcePathStyle: true,
		requestChecksumCalculation: "WHEN_REQUIRED",
		credentials: {
			accessKeyId: "user-files",
			secretAccessKey: "test-secret",
		},
	});
	const signer = await Effect.runPromise(
		createUserDataFileSignerFx({
			client,
			bucket: "user-files",
		}),
	);
	const signingFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		expect(String(input)).toBe("https://app.example.test/api/my/files");
		expect(init?.method).toBe("POST");
		const request = RemoteFileRequestSchema.or(RemoteFileRequestSchema.array()).parse(
			JSON.parse(String(init?.body)),
		);
		const operations = Array.isArray(request)
			? request
			: [
					request,
				];
		const grants = await Effect.runPromise(
			Effect.forEach(operations, (input) => signer.signFx("alice", input)),
		);
		return Response.json(Array.isArray(request) ? grants : grants[0]);
	});
	const connection: BackendConnection = {
		baseUrl: "https://app.example.test/api",
		clientId: "renderer",
		readyFx: Effect.void,
		fetchFn: signingFetchFn,
		subscribeSessionReplacedFn: () => () => {},
	};
	const fileSystem = await Effect.runPromise(
		createRemoteFileSystemFx(connection, dataFetchFn, "alice"),
	);
	return {
		fileSystem,
		signingFetchFn,
	};
};
