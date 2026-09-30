import * as NodeServices from "@effect/platform-node/NodeServices";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import {
	createServer,
	type IncomingMessage,
	type RequestListener,
	type ServerResponse,
} from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { toFetchHandler, toNodeHandler } from "srvx/node";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { RemoteHandler } from "~/authoring-mcp/auth/createRemoteHandlerFx";
import { createRemoteHandlerFx } from "~/authoring-mcp/auth/createRemoteHandlerFx";
import { createFilesystemEditorMcpStorageFx } from "~/authoring-mcp/storage/createFilesystemEditorMcpStorageFx";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const startRemoteHandler = async () => {
	let handler: RemoteHandler | undefined;
	const fetchHandlerFn = toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
		if (handler === undefined) throw new Error("Remote handler is unavailable.");
		handler.handleFn(request, response);
	});
	// Keep the Web route boundary; srvx otherwise unwraps its own Node adapter.
	const nodeHandlerFn = toNodeHandler((request) => fetchHandlerFn(request));
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx declares a Node/HTTP2 intersection, but this server only supplies Node HTTP requests.
	const server = createServer(nodeHandlerFn as RequestListener);
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	cleanups.push(
		() =>
			new Promise<void>((resolve, reject) =>
				server.close((error) => (error === undefined ? resolve() : reject(error))),
			),
	);
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("Expected an ephemeral HTTP port.");
	const origin = new URL(`http://127.0.0.1:${address.port}`);
	const storageRoot = mkdtempSync(join(tmpdir(), "serakki-editor-mcp-auth-"));
	cleanups.push(async () =>
		rmSync(storageRoot, {
			recursive: true,
			force: true,
		}),
	);
	const storage = await Effect.runPromise(
		createFilesystemEditorMcpStorageFx({
			root: join(storageRoot, "editor"),
			runPromiseFn: Effect.runPromise,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const secret = await Effect.runPromise(storage.ensureSecretFx);
	if (secret === undefined) throw new Error("Expected the initial Remote password.");
	const mcpHandler = vi.fn((_request, response) => (response.statusCode = 204));
	const previewHandler = vi.fn((_request, response) => response.end("preview"));
	handler = Effect.runSync(
		createRemoteHandlerFx({
			storage,
			mcpHandlerFn: (request, response) => {
				mcpHandler(request, response);
				response.end();
			},
			artworkImageHandlerFn: (request, response) => previewHandler(request, response),
			boardScreenshotHandlerFn: (request, response) => previewHandler(request, response),
			origin,
			runPromiseFn: Effect.runPromise,
		}),
	);
	return {
		mcpHandler,
		previewHandler,
		origin,
		secret,
	};
};

describe("createRemoteHandlerFx", () => {
	it("routes a public browser image request without an OAuth header", async () => {
		const { origin, previewHandler } = await startRemoteHandler();
		const response = await fetch(new URL("/api/artworks/tree/preview", origin));
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("preview");
		const atlas = await fetch(new URL("/api/artworks/atlas?artworks=%5B%5D", origin));
		expect(atlas.status).toBe(200);
		expect(await atlas.text()).toBe("preview");
		const screenshot = await fetch(
			new URL(`/api/board/screenshots/${"a".repeat(32)}.png`, origin),
		);
		expect(screenshot.status).toBe(200);
		expect(await screenshot.text()).toBe("preview");
		expect(previewHandler).toHaveBeenCalledTimes(3);
	});

	it("completes PKCE login with the generated password and protects the remote MCP endpoint", async () => {
		const { mcpHandler, origin, secret } = await startRemoteHandler();
		const resource = new URL("/api/mcp", origin).href;
		const challenge = await fetch(resource);
		expect(challenge.status).toBe(401);
		const resourceMetadataUrl = challenge.headers
			.get("www-authenticate")
			?.match(/resource_metadata="([^"]+)"/u)?.[1];
		if (resourceMetadataUrl === undefined)
			throw new Error("Expected OAuth resource metadata challenge.");
		const resourceMetadata = await fetch(resourceMetadataUrl);
		expect(resourceMetadata.status).toBe(200);
		const protectedResource = z
			.object({
				resource: z.string(),
				authorization_servers: z.array(z.string()),
			})
			.parse(await resourceMetadata.json());
		expect(protectedResource.resource).toBe(resource);
		const issuer = protectedResource.authorization_servers[0];
		if (issuer === undefined) throw new Error("Expected an OAuth authorization server.");
		const issuerUrl = new URL(issuer);
		const metadata = await fetch(
			new URL(
				`/.well-known/oauth-authorization-server${issuerUrl.pathname.replace(/\/$/u, "")}`,
				issuerUrl,
			),
		);
		expect(metadata.status).toBe(200);
		await expect(metadata.json()).resolves.toMatchObject({
			issuer: new URL("/api/oauth", origin).href,
			registration_endpoint: new URL("/api/oauth/register", origin).href,
		});

		const redirectUri = "http://127.0.0.1:49151/callback";
		const registration = await fetch(new URL("/api/oauth/register", origin), {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				client_name: "Serakki test client",
				redirect_uris: [
					redirectUri,
				],
				token_endpoint_auth_method: "none",
				grant_types: [
					"authorization_code",
					"refresh_token",
				],
				response_types: [
					"code",
				],
			}),
		});
		expect(registration.status).toBe(201);
		const registered = z
			.object({
				client_id: z.string(),
			})
			.parse(await registration.json());
		const verifier = "serakki-editor-mcp-pkce-verifier-abcdefghijklmnopqrstuvwxyz0123456789";
		const codeChallenge = createHash("sha256").update(verifier).digest("base64url");
		const authorize = new URL("/api/oauth/authorize", origin);
		authorize.search = new URLSearchParams({
			client_id: registered.client_id,
			response_type: "code",
			redirect_uri: redirectUri,
			code_challenge: codeChallenge,
			code_challenge_method: "S256",
			state: "serakki-state",
			scope: "editor:mcp",
			resource,
		}).toString();
		const authorization = await fetch(authorize, {
			redirect: "manual",
		});
		expect(authorization.status).toBe(302);
		const consentUrl = authorization.headers.get("location");
		if (consentUrl === null) throw new Error("Expected OAuth consent redirect.");
		const consent = await fetch(consentUrl);
		expect(consent.status).toBe(200);

		const consentFields = new URL(consentUrl).searchParams;
		const wrongPassword = await fetch(new URL("/api/oauth/confirm", origin), {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
			},
			body: new URLSearchParams([
				...consentFields,
				[
					"secret",
					"wrong-password",
				],
			]),
			redirect: "manual",
		});
		expect(wrongPassword.status).toBe(401);
		const approval = await fetch(new URL("/api/oauth/confirm", origin), {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
			},
			body: new URLSearchParams([
				...consentFields,
				[
					"secret",
					secret,
				],
			]),
			redirect: "manual",
		});
		expect(approval.status, await approval.clone().text()).toBe(302);
		const callback = approval.headers.get("location");
		if (callback === null) throw new Error("Expected OAuth callback redirect.");
		expect(new URL(callback).searchParams.get("iss")).toBe(issuer);
		const code = new URL(callback).searchParams.get("code");
		if (code === null) throw new Error("Expected authorization code.");

		const token = await fetch(new URL("/api/oauth/token", origin), {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
			},
			body: new URLSearchParams({
				grant_type: "authorization_code",
				client_id: registered.client_id,
				redirect_uri: redirectUri,
				code,
				code_verifier: verifier,
			}),
		});
		expect(token.status).toBe(200);
		const tokens = z
			.object({
				access_token: z.string(),
			})
			.parse(await token.json());
		const protectedMcp = await fetch(resource, {
			headers: {
				authorization: `Bearer ${tokens.access_token}`,
			},
		});
		expect(protectedMcp.status).toBe(204);
		expect(mcpHandler).toHaveBeenCalledOnce();
	});

	it("rate limits the ngrok-appended client address without trusting spoofed predecessors", async () => {
		const { origin } = await startRemoteHandler();
		const attempt = (forwardedFor: string) =>
			fetch(new URL("/api/oauth/confirm", origin), {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					"x-forwarded-for": forwardedFor,
				},
				body: new URLSearchParams({
					secret: "wrong-password",
				}),
			});

		for (let attemptNumber = 0; attemptNumber < 10; attemptNumber += 1)
			expect((await attempt(`198.51.100.${attemptNumber}, 203.0.113.10`)).status).toBe(401);
		expect((await attempt("192.0.2.200, 203.0.113.10")).status).toBe(429);
		expect((await attempt("192.0.2.200, 203.0.113.11")).status).toBe(401);
	});
});
