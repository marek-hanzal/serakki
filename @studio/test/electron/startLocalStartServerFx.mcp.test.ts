import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, expect, it, vi } from "vitest";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import { createTestImage } from "~test/image-processing/testImage";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	registerMcpCleanup,
} from "~test/authoring-mcp/http/support/createMcpHarness";
import { createNativeMcpCancellationFixtureFn } from "./startLocalStartServerFx.mcpCancellation.test/createNativeMcpCancellationFixtureFn";

const mcpBackend = vi.hoisted(() => ({
	fetchFn: vi.fn<(request: Request) => Response | Promise<Response>>(),
}));

vi.mock("~studio/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => ({
		mcpBackend: {
			ownership: {
				fetchFn: mcpBackend.fetchFn,
			},
		},
	})),
}));

vi.mock("electron", () => ({
	app: {
		exit: vi.fn(),
	},
	session: {
		defaultSession: {
			cookies: {
				set: vi.fn(async () => {}),
			},
		},
	},
}));

afterEach(cleanupMcpHarnesses);

it("serves MCP-returned media URLs through the local listener and public Start handler", async () => {
	const png = Buffer.from(createTestPngBytes());
	const fixture = await createNativeMcpCancellationFixtureFn({
		boardCommandFx: (_projectId, commands) =>
			Effect.succeed({
				status: "success",
				text: "Captured Board",
				steps: commands.map(({ id }) => ({
					id,
					type: "screenshot" as const,
					status: "success" as const,
					result: {
						mimeType: "image/png" as const,
					},
				})),
				screenshots: commands.map(({ id }) => ({
					id,
					dataUrl: `data:image/png;base64,${png.toString("base64")}`,
				})),
			}),
	});
	mcpBackend.fetchFn.mockImplementation(fixture.fetchFn);
	const source = join(fixture.root, "tree.avif");
	const artwork = await createTestImage({
		width: 1,
		height: 1,
	});
	await writeFile(source, artwork);
	const artworkId = 6001;
	await Effect.runPromise(
		fixture.repository.upsertResourceFilesFx({
			projectId: fixture.project.projectId,
			resources: [
				{
					uid: artworkId,
					title: "Tree",
					type: "artwork",
					path: source,
					size: artwork.length,
				},
			],
		}),
	);
	const client = await connectMcpClient(fixture.port);
	const requests = [
		{
			name: "artwork_preview",
			arguments: {
				artworkId,
			},
		},
		{
			name: "board_command",
			arguments: {
				commands: [
					{
						id: "capture",
						type: "screenshot",
					},
				],
			},
		},
	];
	for (const request of requests) {
		const result = await client.callTool(request);
		expect(result.isError).not.toBe(true);
		const text = result.content.find(
			(part) => part.type === "text" && part.text.includes("Download: "),
		);
		const image = result.content.find((part) => part.type === "image");
		const url =
			text?.type === "text" ? text.text.match(/Download: (https?:\/\/\S+)/u)?.[1] : undefined;
		if (url === undefined || image?.type !== "image")
			throw new Error("Expected a returned image and URL.");
		expect(new URL(url).origin).toBe(fixture.origin);
		const response = await fetch(url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			Buffer.from(image.data, "base64"),
		);
	}
	const proxyClient = new Client({
		name: "manual-proxy-test",
		version: "1.0.0",
	});
	registerMcpCleanup(() => proxyClient.close());
	await proxyClient.connect(
		new StreamableHTTPClientTransport(new URL("/api/mcp", fixture.origin), {
			requestInit: {
				headers: {
					Host: "public.example.test",
					Origin: "https://public.example.test",
					"X-Forwarded-Host": "internal.example.test, public.example.test:8443",
					"X-Forwarded-Proto": "http, https",
				},
			},
		}),
	);
	{
		const request = requests[0]!;
		const result = await proxyClient.callTool(request);
		expect(result.isError).not.toBe(true);
		const text = result.content.find(
			(part) => part.type === "text" && part.text.includes("Download: "),
		);
		const url =
			text?.type === "text" ? text.text.match(/Download: (https?:\/\/\S+)/u)?.[1] : undefined;
		if (url === undefined) throw new Error("Expected a proxied download URL.");
		expect(new URL(url).origin).toBe("https://public.example.test:8443");
		expect(
			(await fetch(new URL(new URL(url).pathname + new URL(url).search, fixture.origin)))
				.status,
		).toBe(200);
	}
	await proxyClient.close();
	const localResult = await client.callTool(requests[0]!);
	expect(
		localResult.content.some(
			(part) => part.type === "text" && part.text.includes(`Download: ${fixture.origin}/`),
		),
	).toBe(true);
}, 30_000);
