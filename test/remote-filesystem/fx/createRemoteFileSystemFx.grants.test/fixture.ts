import { S3Client } from "@aws-sdk/client-s3";
import { Clock, Effect } from "effect";
import { expect, vi } from "vitest";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";

export const createGameGrantFixtureFx = Effect.fn("createGameGrantFixtureFx")(function* (
	userId = "alice",
) {
	const prefix = `${userId}/`;
	const clock = yield* Clock.Clock;
	const client = new S3Client({
		endpoint: "https://storage.example.test",
		region: "de",
		forcePathStyle: true,
		requestChecksumCalculation: "WHEN_REQUIRED",
		credentials: {
			accessKeyId: "user-files",
			secretAccessKey: "test-secret",
		},
	});
	const signer = yield* createUserDataFileSignerFx({
		client,
		bucket: "user-files",
	});
	const signingFetchFn = vi.fn<typeof fetch>(async (_input, init) => {
		const input = RemoteFileRequestSchema.or(RemoteFileRequestSchema.array()).parse(
			JSON.parse(String(init?.body)),
		);
		const accesses = await Effect.runPromise(
			Effect.forEach(
				Array.isArray(input)
					? input
					: [
							input,
						],
				(request) => signer.signFx(userId, request),
			).pipe(Effect.provideService(Clock.Clock, clock)),
		);
		return Response.json(Array.isArray(input) ? accesses : accesses[0]);
	});
	const objects = new Map<
		string,
		{
			bytes: Uint8Array;
			modifiedAtMs: number;
		}
	>();
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		if (url.searchParams.get("list-type") === "2") {
			const requestedPrefix = (url.searchParams.get("prefix") ?? "").slice(prefix.length);
			const contents = [
				...objects,
			]
				.filter(([path]) => path.startsWith(requestedPrefix))
				.map(
					([path, object]) =>
						`<Contents><Key>${prefix}${path}</Key><Size>${object.bytes.byteLength}</Size><LastModified>${new Date(object.modifiedAtMs).toISOString()}</LastModified></Contents>`,
				)
				.join("");
			return new Response(
				`<ListBucketResult>${contents}<IsTruncated>false</IsTruncated></ListBucketResult>`,
			);
		}
		const path = decodeURIComponent(url.pathname).slice(`/user-files/${prefix}`.length);
		expect(init?.credentials).toBe("omit");
		if (init?.method === "PUT") {
			objects.set(path, {
				bytes: new Uint8Array(await new Response(init.body).arrayBuffer()),
				modifiedAtMs: clock.currentTimeMillisUnsafe(),
			});
			return new Response(null);
		}
		if (init?.method === "DELETE") {
			objects.delete(path);
			return new Response(null, {
				status: 204,
			});
		}
		const object = objects.get(path);
		return new Response(
			init?.method === "HEAD" || object === undefined ? null : Uint8Array.from(object.bytes),
			{
				status: object === undefined ? 404 : 200,
				headers:
					object === undefined
						? {}
						: {
								"Content-Length": String(object.bytes.byteLength),
								"Last-Modified": new Date(object.modifiedAtMs).toUTCString(),
							},
			},
		);
	});
	let admitted = true;
	const connection: BackendConnection = {
		baseUrl: "https://app.example.test/api",
		clientId: "renderer",
		fetchFn: signingFetchFn,
		readyFx: Effect.suspend(() =>
			admitted ? Effect.void : Effect.fail(new Error("Retired document.")),
		),
		subscribeSessionReplacedFn: () => () => {},
	};
	const files = yield* createRemoteFileSystemFx(connection, dataFetchFn);
	return {
		files,
		connection,
		signingFetchFn,
		dataFetchFn,
		objects,
		retireFn: () => {
			admitted = false;
		},
	};
});
