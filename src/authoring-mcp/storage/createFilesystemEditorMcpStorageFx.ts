import { randomBytes, timingSafeEqual } from "node:crypto";
import { Effect, FileSystem, Path, Semaphore } from "effect";
import {
	OAuthClientInformationFullSchema,
	type AccessToken,
	type AuthorizationCode,
	type OAuthClientInformationFull,
	type OAuthClientMetadata,
	type OAuthServerModel,
	type RefreshToken,
} from "mcp-oauth-server";
import { z } from "zod";

/*
	OAuth records are library-owned protocol data, but the persisted collection and
	its identities are Serakki-owned. Parse the complete records before indexing them.
*/
const StoredDateSchema = z.iso
	.datetime()
	.transform((value) => new Date(value))
	.meta({
		id: "StoredDateSchema",
		description: "One persisted MCP OAuth timestamp decoded as a Date.",
	});
const StoredAuthorizationCodeSchema = z
	.object({
		authorizationCode: z.string().min(1),
		clientId: z.string().min(1),
		userId: z.string().min(1),
		expiresAt: StoredDateSchema,
		codeChallenge: z.string().min(1),
		redirectUri: z.string().min(1),
		state: z.string().optional(),
		scopes: z.array(z.string()).optional(),
		resource: z.string().optional(),
		grantId: z.string().optional(),
	})
	.strict()
	.meta({
		id: "StoredAuthorizationCodeSchema",
		description: "One complete persisted MCP OAuth authorization code.",
	});
const StoredAccessTokenSchema = z
	.object({
		token: z.string().min(1),
		expiresAt: StoredDateSchema,
		scopes: z.array(z.string()),
		clientId: z.string().min(1),
		userId: z.string().optional(),
		resource: z.string().optional(),
		grantId: z.string().optional(),
	})
	.strict()
	.meta({
		id: "StoredAccessTokenSchema",
		description: "One complete persisted MCP OAuth access token.",
	});
const StoredRefreshTokenSchema = StoredAccessTokenSchema.meta({
	id: "StoredRefreshTokenSchema",
	description: "One complete persisted MCP OAuth refresh token.",
});

import { EditorMcpNgrokSettingsSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { McpStorage } from "./McpStorage";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

const MaxClients = 100;

interface StoredNgrok {
	readonly authtoken: string;
	readonly domain: string;
}

interface StoredState {
	readonly ngrok?: StoredNgrok;
	readonly password: string;
	readonly clients: ReadonlyArray<OAuthClientInformationFull>;
	readonly authorizationCodes: ReadonlyArray<AuthorizationCode>;
	readonly accessTokens: ReadonlyArray<AccessToken>;
	readonly refreshTokens: ReadonlyArray<RefreshToken>;
}

interface State {
	ngrok?: StoredNgrok;
	readonly password: string;
	readonly clients: Map<string, OAuthClientInformationFull>;
	readonly authorizationCodes: Map<string, AuthorizationCode>;
	readonly accessTokens: Map<string, AccessToken>;
	readonly refreshTokens: Map<string, RefreshToken>;
}

// Authentication entropy belongs to native crypto, independently of seeded gameplay Random.
const createPasswordFx = Effect.try({
	try: () => `serakki_mcp_${randomBytes(32).toString("base64url")}`,
	catch: (cause) => cause,
});

const createStateFn = (password: string, ngrok?: StoredNgrok): State => ({
	...(ngrok === undefined
		? {}
		: {
				ngrok,
			}),
	password,
	clients: new Map(),
	authorizationCodes: new Map(),
	accessTokens: new Map(),
	refreshTokens: new Map(),
});

const isRecordFn = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const indexedMapFn = <Value>(values: ReadonlyArray<Value>, readIdFn: (value: Value) => string) => {
	const entries = values.map(
		(value) =>
			[
				readIdFn(value),
				value,
			] as const,
	);
	if (new Set(entries.map(([id]) => id)).size !== entries.length) return null;
	return new Map(entries);
};

const parseStateFn = (stored: string): State | null => {
	try {
		const value: unknown = JSON.parse(stored);
		// biome-ignore-start lint/plugin/review-long-condition: The persisted envelope needs a nonempty password and all four collections before any record is parsed.
		if (
			!isRecordFn(value) ||
			typeof value.password !== "string" ||
			value.password === "" ||
			!Array.isArray(value.clients) ||
			!Array.isArray(value.authorizationCodes) ||
			!Array.isArray(value.accessTokens) ||
			!Array.isArray(value.refreshTokens)
		)
			return null;
		// biome-ignore-end lint/plugin/review-long-condition: Persisted envelope admission ends here.
		let ngrok: StoredNgrok | undefined;
		if (value.ngrok !== undefined) {
			// biome-ignore-start lint/plugin/review-long-condition: Stored ngrok settings require both nonempty credential fields as one optional value.
			if (
				!isRecordFn(value.ngrok) ||
				typeof value.ngrok.authtoken !== "string" ||
				typeof value.ngrok.domain !== "string" ||
				value.ngrok.authtoken === "" ||
				value.ngrok.domain === ""
			)
				return null;
			// biome-ignore-end lint/plugin/review-long-condition: Optional ngrok admission ends here.
			ngrok = {
				authtoken: value.ngrok.authtoken,
				domain: value.ngrok.domain,
			};
		}
		const clients = indexedMapFn(
			value.clients.map((client) => OAuthClientInformationFullSchema.parse(client)),
			(client) => client.client_id,
		);
		const authorizationCodes = indexedMapFn(
			value.authorizationCodes.map((code) => StoredAuthorizationCodeSchema.parse(code)),
			(code) => code.authorizationCode,
		);
		const accessTokens = indexedMapFn(
			value.accessTokens.map((token) => StoredAccessTokenSchema.parse(token)),
			(token) => token.token,
		);
		const refreshTokens = indexedMapFn(
			value.refreshTokens.map((token) => StoredRefreshTokenSchema.parse(token)),
			(token) => token.token,
		);
		if (
			clients === null ||
			authorizationCodes === null ||
			accessTokens === null ||
			refreshTokens === null
		)
			return null;
		return {
			...(ngrok === undefined
				? {}
				: {
						ngrok,
					}),
			password: value.password,
			clients,
			authorizationCodes,
			accessTokens,
			refreshTokens,
		};
	} catch {
		return null;
	}
};

const serializeStateFn = (state: State): StoredState => ({
	...(state.ngrok === undefined
		? {}
		: {
				ngrok: state.ngrok,
			}),
	password: state.password,
	clients: [
		...state.clients.values(),
	],
	authorizationCodes: [
		...state.authorizationCodes.values(),
	],
	accessTokens: [
		...state.accessTokens.values(),
	],
	refreshTokens: [
		...state.refreshTokens.values(),
	],
});

const cloneStateFn = (state: State): State => ({
	...state,
	clients: new Map(state.clients),
	authorizationCodes: new Map(state.authorizationCodes),
	accessTokens: new Map(state.accessTokens),
	refreshTokens: new Map(state.refreshTokens),
});

export namespace createFilesystemEditorMcpStorageFx {
	export interface Props {
		readonly root: string;
		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
		) => Promise<Value>;
	}
}

/** Captures the host platform for installation-wide MCP configuration and OAuth state. */
export const createFilesystemEditorMcpStorageFx = Effect.fn("createFilesystemEditorMcpStorageFx")(
	function* ({ root, runPromiseFn }: createFilesystemEditorMcpStorageFx.Props) {
		const fileSystem = yield* FileSystem.FileSystem;
		const storagePath = yield* Path.Path;
		const path = storagePath.join(root, "mcp.json");
		const lock = storagePath.join(root, ".mcp.lock");
		const filesystemWrite = yield* createFilesystemWriteFx();
		const operations = yield* Semaphore.make(1);
		let state: State | undefined;
		const writeStateFx = (next: State) =>
			filesystemWrite.replaceFileFx({
				lock,
				target: path,
				bytes: new TextEncoder().encode(JSON.stringify(serializeStateFn(next))),
			});
		const readDiskFx = Effect.gen(function* () {
			const stored = (yield* fileSystem.exists(path))
				? yield* fileSystem.readFileString(path)
				: undefined;
			let loaded = stored === undefined ? null : parseStateFn(stored);
			if (loaded === null) {
				loaded = createStateFn(yield* createPasswordFx);
				yield* writeStateFx(loaded);
			}
			state = loaded;
			return loaded;
		});
		const loadFx = Effect.suspend(() =>
			state === undefined
				? filesystemWrite.withLockFx(lock, readDiskFx)
				: Effect.succeed(state),
		);
		const readStateFx = operations.withPermits(1)(loadFx);
		const mutateFx = (changeFn: (next: State) => void) =>
			operations.withPermits(1)(
				filesystemWrite.withLockFx(
					lock,
					Effect.gen(function* () {
						const next = cloneStateFn(yield* readDiskFx);
						yield* Effect.sync(() => changeFn(next));
						yield* writeStateFx(next);
						state = next;
					}),
				),
			);
		const model: OAuthServerModel = {
			async getClient(clientId) {
				return (await runPromiseFn(readStateFx)).clients.get(clientId);
			},
			async registerClient(client: OAuthClientMetadata) {
				const registered = OAuthClientInformationFullSchema.parse(client);
				await runPromiseFn(
					mutateFx((next) => {
						if (
							!next.clients.has(registered.client_id) &&
							next.clients.size >= MaxClients
						)
							throw new Error(
								"Remote MCP client limit reached. Reset auth to clear it.",
							);
						next.clients.set(registered.client_id, registered);
					}),
				);
				return registered;
			},
			async saveAuthorizationCode(code) {
				await runPromiseFn(
					mutateFx((next) => next.authorizationCodes.set(code.authorizationCode, code)),
				);
			},
			async consumeAuthorizationCode(token, clientId) {
				let consumed: AuthorizationCode | undefined;
				await runPromiseFn(
					mutateFx((next) => {
						const code = next.authorizationCodes.get(token);
						if (code?.clientId !== clientId) return;
						consumed = code;
						next.authorizationCodes.delete(token);
					}),
				);
				return consumed;
			},
			async revokeAuthorizationCode(token) {
				await runPromiseFn(mutateFx((next) => next.authorizationCodes.delete(token)));
			},
			async saveAccessToken(token) {
				await runPromiseFn(mutateFx((next) => next.accessTokens.set(token.token, token)));
			},
			async getAccessToken(token) {
				return (await runPromiseFn(readStateFx)).accessTokens.get(token);
			},
			async revokeAccessToken(token, clientId) {
				let revoked: AccessToken | undefined;
				await runPromiseFn(
					mutateFx((next) => {
						const accessToken = next.accessTokens.get(token);
						if (accessToken?.clientId !== clientId) return;
						revoked = accessToken;
						next.accessTokens.delete(token);
					}),
				);
				return revoked;
			},
			async saveRefreshToken(token) {
				await runPromiseFn(mutateFx((next) => next.refreshTokens.set(token.token, token)));
			},
			async consumeRefreshToken(token, clientId) {
				let consumed: RefreshToken | undefined;
				await runPromiseFn(
					mutateFx((next) => {
						const refreshToken = next.refreshTokens.get(token);
						if (refreshToken?.clientId !== clientId) return;
						consumed = refreshToken;
						next.refreshTokens.delete(token);
					}),
				);
				return consumed;
			},
			async revokeRefreshToken(token, clientId) {
				let revoked: RefreshToken | undefined;
				await runPromiseFn(
					mutateFx((next) => {
						const refreshToken = next.refreshTokens.get(token);
						if (refreshToken?.clientId !== clientId) return;
						revoked = refreshToken;
						next.refreshTokens.delete(token);
					}),
				);
				return revoked;
			},
			async revokeGrant(grantId) {
				await runPromiseFn(
					mutateFx((next) => {
						for (const token of next.accessTokens.values())
							if (token.grantId === grantId) next.accessTokens.delete(token.token);
						for (const token of next.refreshTokens.values())
							if (token.grantId === grantId) next.refreshTokens.delete(token.token);
					}),
				);
			},
		};
		return {
			model,
			readNgrokFx: Effect.gen(function* () {
				const ngrok = (yield* readStateFx).ngrok;
				if (ngrok === undefined) return undefined;
				return yield* Effect.try({
					try: () => EditorMcpNgrokSettingsSchema.parse(ngrok),
					catch: (cause) => cause,
				});
			}).pipe(
				Effect.catch((cause) =>
					Effect.sync(() =>
						console.error("Remote MCP ngrok configuration could not be read.", cause),
					).pipe(Effect.as(undefined)),
				),
			),
			writeNgrokFx: (configuration) =>
				Effect.gen(function* () {
					const parsed = yield* Effect.try({
						try: () => EditorMcpNgrokSettingsSchema.parse(configuration),
						catch: (cause) => cause,
					});
					yield* mutateFx((next) => {
						next.ngrok = parsed;
					});
				}),
			ensureSecretFx: readStateFx.pipe(Effect.map((current) => current.password)),
			verifySecretFx: (candidate) =>
				Effect.gen(function* () {
					const password = (yield* readStateFx).password;
					return yield* Effect.try({
						try: () => {
							const expected = Buffer.from(password);
							const actual = Buffer.from(candidate);
							return (
								expected.length === actual.length &&
								timingSafeEqual(expected, actual)
							);
						},
						catch: (cause) => cause,
					});
				}),
			resetFx: operations.withPermits(1)(
				filesystemWrite.withLockFx(
					lock,
					Effect.gen(function* () {
						const current = yield* readDiskFx;
						const next = createStateFn(yield* createPasswordFx, current.ngrok);
						yield* writeStateFx(next);
						state = next;
						return next.password;
					}),
				),
			),
		} satisfies McpStorage;
	},
);
