import { createHash, createHmac } from "node:crypto";
import { createServer } from "node:http";
import { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";

const encodeQueryFn = (value: string) =>
	encodeURIComponent(value).replace(
		/[!'()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);

/** Verifies the actual request headers against SigV4 rather than trusting signing metadata. */
const readSignatureFn = (method: string, url: URL, headers: Headers) => {
	const signedHeaders = url.searchParams.get("X-Amz-SignedHeaders") ?? "";
	const query = [
		...url.searchParams,
	]
		.filter(([key]) => key !== "X-Amz-Signature")
		.map(([key, value]) => [
			encodeQueryFn(key),
			encodeQueryFn(value),
		])
		.sort(([left = ""], [right = ""]) => {
			if (left === right) return 0;
			return left < right ? -1 : 1;
		})
		.map(([key, value]) => `${key}=${value}`)
		.join("&");
	const canonicalHeaders = signedHeaders
		.split(";")
		.map((name) => `${name}:${headers.get(name) ?? ""}\n`)
		.join("");
	const canonicalRequest = `${method}\n${url.pathname}\n${query}\n${canonicalHeaders}\n${signedHeaders}\nUNSIGNED-PAYLOAD`;
	const scope = (url.searchParams.get("X-Amz-Credential") ?? "").split("/").slice(1);
	let signingKey: Buffer = Buffer.from("AWS4test-secret");
	for (const part of scope) signingKey = createHmac("sha256", signingKey).update(part).digest();
	const stringToSign = `AWS4-HMAC-SHA256\n${url.searchParams.get("X-Amz-Date")}\n${scope.join("/")}\n${createHash("sha256").update(canonicalRequest).digest("hex")}`;
	return createHmac("sha256", signingKey).update(stringToSign).digest("hex");
};

it.each([
	{
		path: "editor/projects/%2E%2E/artwork/%2F.avif",
		reusable: false,
		grantCount: 2,
		nextBytes: undefined,
		signedHeaders: "content-length;content-type;host",
		bytes: new Uint8Array([
			0,
			1,
			254,
			255,
		]),
		contentType: "image/avif",
	},
	{
		path: "editor/projects/%2E%2E/artwork/%2F.avif",
		reusable: false,
		grantCount: 2,
		nextBytes: undefined,
		signedHeaders: "content-length;host",
		bytes: new Uint8Array(),
		contentType: undefined,
	},
	{
		path: "game/saves/%2Fgame/current.serasave",
		reusable: true,
		grantCount: 11,
		nextBytes: Uint8Array.of(4, 5, 6, 7, 8),
		signedHeaders: "content-type;host",
		bytes: Uint8Array.of(1, 2, 3),
		contentType: "application/octet-stream",
	},
	{
		path: "editor/projects/%2E%2E/project.json",
		reusable: true,
		grantCount: 1,
		nextBytes: new TextEncoder().encode('{"revision":2,"title":"A larger snapshot"}'),
		signedHeaders: "content-type;host",
		bytes: new TextEncoder().encode('{"revision":1}'),
		contentType: "application/json",
	},
])(
	"actual fetch supplies the signed byte length automatically and preserves literal escaped filenames ($contentType)",
	async ({ bytes, contentType, path, reusable, grantCount, nextBytes, signedHeaders }) => {
		let received:
			| {
					readonly method: string;
					readonly url: string;
					readonly headers: Headers;
					readonly bytes: Uint8Array;
			  }
			| undefined;
		const server = createServer(async (request, response) => {
			const chunks: Buffer[] = [];
			for await (const chunk of request) chunks.push(Buffer.from(chunk));
			const headers = new Headers();
			for (const [key, value] of Object.entries(request.headers)) {
				if (value !== undefined)
					headers.set(key, Array.isArray(value) ? value.join(",") : value);
			}
			received = {
				method: request.method ?? "",
				url: request.url ?? "",
				headers,
				bytes: Buffer.concat(chunks),
			};
			response.writeHead(200).end();
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const address = server.address();
		if (address === null || typeof address === "string")
			throw new Error("Missing test server address.");
		const endpoint = `http://127.0.0.1:${address.port}`;
		const client = new S3Client({
			endpoint,
			region: "de",
			forcePathStyle: true,
			requestChecksumCalculation: "WHEN_REQUIRED",
			credentials: {
				accessKeyId: "user-files",
				secretAccessKey: "test-secret",
			},
		});
		try {
			const signer = await Effect.runPromise(
				createUserDataFileSignerFx({
					client,
					bucket: "user-files",
				}),
			);
			const metadata: RemoteFileRequestSchema.Type[] = [];
			const connection: BackendConnection = {
				baseUrl: "https://app.example.test/api",
				clientId: "renderer",
				readyFx: Effect.void,
				subscribeSessionReplacedFn: () => () => {},
				fetchFn: async (_input, init) => {
					const input = RemoteFileRequestSchema.or(RemoteFileRequestSchema.array()).parse(
						JSON.parse(String(init?.body)),
					);
					const requests = Array.isArray(input)
						? input
						: [
								input,
							];
					metadata.push(...requests);
					const accesses = await Effect.runPromise(
						Effect.forEach(requests, (request) => signer.signFx("alice", request)),
					);
					return Response.json(Array.isArray(input) ? accesses : accesses[0]);
				},
			};
			const fileSystem = await Effect.runPromise(createRemoteFileSystemFx(connection));
			await Effect.runPromise(fileSystem.writeFx(path, bytes, contentType));
			const firstUrl = received?.url;
			const uploaded = nextBytes ?? bytes;
			if (reusable) await Effect.runPromise(fileSystem.writeFx(path, uploaded, contentType));
			expect(metadata).toHaveLength(grantCount);
			expect(
				metadata.filter((request) => request.path === path && request.action === "write"),
			).toEqual([
				{
					action: "write",
					path,
					...(reusable
						? {}
						: {
								size: bytes.byteLength,
							}),
					...(contentType === undefined
						? {}
						: {
								contentType,
							}),
				},
			]);
			if (received === undefined) throw new Error("Direct upload did not reach the server.");
			expect(new Uint8Array(received.bytes)).toEqual(uploaded);
			expect(received.headers.get("content-length")).toBe(String(uploaded.byteLength));
			expect(received.headers.get("content-type")).toBe(contentType ?? null);
			const url = new URL(received.url, endpoint);
			expect(url.pathname).toBe(
				`/user-files/alice/${path.split("/").map(encodeURIComponent).join("/")}`,
			);
			expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe(signedHeaders);
			expect(readSignatureFn(received.method, url, received.headers)).toBe(
				url.searchParams.get("X-Amz-Signature"),
			);
			if (contentType !== undefined) {
				const changedType = new Headers(received.headers);
				changedType.set("content-type", "text/plain");
				expect(readSignatureFn(received.method, url, changedType)).not.toBe(
					url.searchParams.get("X-Amz-Signature"),
				);
			}

			const changedHeaders = new Headers(received.headers);
			changedHeaders.set("content-length", "17");
			if (reusable) {
				expect(received.url).toBe(firstUrl);
				expect(readSignatureFn(received.method, url, changedHeaders)).toBe(
					url.searchParams.get("X-Amz-Signature"),
				);
			} else {
				expect(readSignatureFn(received.method, url, changedHeaders)).not.toBe(
					url.searchParams.get("X-Amz-Signature"),
				);
			}
		} finally {
			client.destroy();
			server.closeIdleConnections();
			await new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve())),
			);
		}
	},
);
