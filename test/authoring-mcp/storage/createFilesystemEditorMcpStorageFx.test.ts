import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import {
	OAuthClientInformationFullSchema,
	type AccessToken,
	type AuthorizationCode,
	type RefreshToken,
} from "mcp-oauth-server";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { createFilesystemEditorMcpStorageFx } from "~/authoring-mcp/storage/createFilesystemEditorMcpStorageFx";

const directories: string[] = [];

const clientFn = (clientId: string, redirectUri = "http://127.0.0.1/callback") =>
	OAuthClientInformationFullSchema.parse({
		client_id: clientId,
		redirect_uris: [
			redirectUri,
		],
	});

afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, {
			recursive: true,
			force: true,
		});
});

const createStorage = (
	runPromiseFn: createFilesystemEditorMcpStorageFx.Props["runPromiseFn"] = Effect.runPromise,
) => {
	const directory = mkdtempSync(join(tmpdir(), "serakki-mcp-storage-test-"));
	directories.push(directory);
	const root = join(directory, "editor");
	return Effect.runPromise(
		createFilesystemEditorMcpStorageFx({
			root,
			runPromiseFn,
		}).pipe(Effect.provide(NodeServices.layer)),
	).then((storage) => ({
		directory,
		root,
		storage,
	}));
};

const authorizationCode = (): AuthorizationCode => ({
	authorizationCode: "authorization-code",
	clientId: "client-one",
	userId: "serakki-owner",
	expiresAt: new Date(Date.now() + 60_000),
	codeChallenge: "challenge",
	redirectUri: "http://127.0.0.1/callback",
	scopes: [
		"editor:mcp",
	],
});

const refreshToken = (): RefreshToken => ({
	token: "refresh-token",
	expiresAt: new Date(Date.now() + 60_000),
	scopes: [
		"editor:mcp",
	],
	clientId: "client-one",
	userId: "serakki-owner",
});

describe("createFilesystemEditorMcpStorageFx", () => {
	it("routes OAuth mutations through the owning callback runtime", async () => {
		let runtimeCalls = 0;
		const { storage } = await createStorage((effect) => {
			runtimeCalls += 1;
			return Effect.runPromise(effect);
		});

		await storage.model.registerClient?.(
			clientFn("runtime-client", "http://127.0.0.1/callback"),
		);
		expect(runtimeCalls).toBe(1);
	});

	it("retains concurrent OAuth updates from distinct storage instances", async () => {
		const first = await createStorage();
		await Effect.runPromise(first.storage.ensureSecretFx);
		const second = await Effect.runPromise(
			createFilesystemEditorMcpStorageFx({
				root: first.root,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await Promise.all([
			first.storage.model.registerClient?.(clientFn("client-left", "http://127.0.0.1/left")),
			second.model.registerClient?.(clientFn("client-right", "http://127.0.0.1/right")),
		]);

		const stored = z
			.object({
				clients: z.array(
					z.object({
						client_id: z.string(),
					}),
				),
			})
			.parse(JSON.parse(readFileSync(join(first.root, "mcp.json"), "utf8")));
		expect(stored.clients.map(({ client_id }) => client_id).sort()).toEqual([
			"client-left",
			"client-right",
		]);
	});

	it("persists all MCP state in one local file", async () => {
		const first = await createStorage();
		const configured = first.storage;
		await Effect.runPromise(
			configured.writeNgrokFx({
				authtoken: "ngrok-secret-token",
				domain: "mcp.example.com",
			}),
		);
		const password = await Effect.runPromise(configured.ensureSecretFx);
		await configured.model.registerClient?.(
			clientFn("client-one", "http://127.0.0.1/callback"),
		);
		const accessToken: AccessToken = {
			token: "access-token",
			expiresAt: new Date(Date.now() + 60_000),
			scopes: [
				"editor:mcp",
			],
			clientId: "client-one",
		};
		await configured.model.saveAccessToken(accessToken, clientFn("client-one"));

		const reopened = await Effect.runPromise(
			createFilesystemEditorMcpStorageFx({
				root: first.root,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(await Effect.runPromise(reopened.readNgrokFx)).toEqual({
			authtoken: "ngrok-secret-token",
			domain: "mcp.example.com",
		});
		expect(await Effect.runPromise(reopened.ensureSecretFx)).toBe(password);
		expect(await reopened.model.getClient("client-one")).toBeDefined();
		expect(await reopened.model.getAccessToken("access-token")).toMatchObject(accessToken);
		expect((await reopened.model.getAccessToken("access-token"))?.expiresAt).toBeInstanceOf(
			Date,
		);

		const path = join(first.root, "mcp.json");
		const raw = readFileSync(path, "utf8");
		expect(raw).toContain("ngrok-secret-token");
		expect(JSON.parse(raw)).toMatchObject({
			ngrok: {
				authtoken: "ngrok-secret-token",
			},
		});
	});

	it("resets OAuth state and password while preserving transport configuration", async () => {
		const { storage } = await createStorage();
		await Effect.runPromise(
			storage.writeNgrokFx({
				authtoken: "ngrok-secret-token",
				domain: "mcp.example.com",
			}),
		);
		const original = await Effect.runPromise(storage.ensureSecretFx);
		await storage.model.registerClient?.(clientFn("client-one", "http://127.0.0.1/callback"));
		await storage.model.saveRefreshToken(refreshToken(), clientFn("client-one"));

		const replacement = await Effect.runPromise(storage.resetFx);
		expect(replacement).not.toBe(original);
		expect(await Effect.runPromise(storage.verifySecretFx(original))).toBe(false);
		expect(await Effect.runPromise(storage.verifySecretFx(replacement))).toBe(true);
		expect(await Effect.runPromise(storage.readNgrokFx)).toEqual({
			authtoken: "ngrok-secret-token",
			domain: "mcp.example.com",
		});
		expect(await storage.model.getClient("client-one")).toBeUndefined();
		expect(
			await storage.model.consumeRefreshToken?.("refresh-token", "client-one"),
		).toBeUndefined();
	});

	it("rejects incomplete persisted OAuth identities instead of indexing undefined keys", async () => {
		const first = await createStorage();
		await Effect.runPromise(first.storage.ensureSecretFx);
		const path = join(first.root, "mcp.json");
		const stored = JSON.parse(readFileSync(path, "utf8"));
		stored.accessTokens = [
			{
				expiresAt: new Date(Date.now() + 60_000).toISOString(),
				scopes: [
					"editor:mcp",
				],
				clientId: "client-one",
			},
		];
		writeFileSync(path, JSON.stringify(stored));

		const reopened = await Effect.runPromise(
			createFilesystemEditorMcpStorageFx({
				root: first.root,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		expect(await reopened.model.getAccessToken("undefined")).toBeUndefined();
		expect(JSON.parse(readFileSync(path, "utf8")).accessTokens).toEqual([]);
	});

	it("resets the complete auth state when persisted identities are duplicated", async () => {
		const first = await createStorage();
		const password = await Effect.runPromise(first.storage.ensureSecretFx);
		await first.storage.model.registerClient?.(clientFn("duplicated-client"));
		const path = join(first.root, "mcp.json");
		const stored = JSON.parse(readFileSync(path, "utf8"));
		stored.clients.push(stored.clients[0]);
		writeFileSync(path, JSON.stringify(stored));
		const reopened = await Effect.runPromise(
			createFilesystemEditorMcpStorageFx({
				root: first.root,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		expect(await reopened.model.getClient("duplicated-client")).toBeUndefined();
		expect(await Effect.runPromise(reopened.ensureSecretFx)).not.toBe(password);
		expect(await Effect.runPromise(reopened.verifySecretFx(password))).toBe(false);
		expect(JSON.parse(readFileSync(path, "utf8")).clients).toEqual([]);
	});

	it("consumes authorization codes and refresh tokens once without cross-client invalidation", async () => {
		const { storage } = await createStorage();
		await storage.model.saveAuthorizationCode?.(authorizationCode(), clientFn("client-one"));
		expect(
			await storage.model.consumeAuthorizationCode?.("authorization-code", "client-two"),
		).toBeUndefined();
		const authorizationResults = await Promise.all([
			storage.model.consumeAuthorizationCode?.("authorization-code", "client-one"),
			storage.model.consumeAuthorizationCode?.("authorization-code", "client-one"),
		]);
		expect(authorizationResults.filter((result) => result !== undefined)).toHaveLength(1);

		await storage.model.saveRefreshToken(refreshToken(), clientFn("client-one"));
		expect(
			await storage.model.consumeRefreshToken?.("refresh-token", "client-two"),
		).toBeUndefined();
		const refreshResults = await Promise.all([
			storage.model.consumeRefreshToken?.("refresh-token", "client-one"),
			storage.model.consumeRefreshToken?.("refresh-token", "client-one"),
		]);
		expect(refreshResults.filter((result) => result !== undefined)).toHaveLength(1);
	});

	it("revokes access and refresh tokens only for the selected grant", async () => {
		const { storage } = await createStorage();
		const createAccessToken = (token: string, grantId: string): AccessToken => ({
			token,
			expiresAt: new Date(Date.now() + 60_000),
			scopes: [
				"editor:mcp",
			],
			clientId: "client-one",
			grantId,
		});
		await storage.model.saveAccessToken(
			createAccessToken("removed-access", "removed"),
			clientFn("client-one"),
		);
		await storage.model.saveAccessToken(
			createAccessToken("kept-access", "kept"),
			clientFn("client-one"),
		);
		await storage.model.saveRefreshToken(
			{
				...refreshToken(),
				token: "removed-refresh",
				grantId: "removed",
			},
			clientFn("client-one"),
		);

		await storage.model.revokeGrant("removed");

		expect(await storage.model.getAccessToken("removed-access")).toBeUndefined();
		expect(await storage.model.getAccessToken("kept-access")).toBeDefined();
		expect(
			await storage.model.consumeRefreshToken?.("removed-refresh", "client-one"),
		).toBeUndefined();
	});
});
