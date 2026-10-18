import type { IncomingMessage, ServerResponse } from "node:http";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { Effect } from "effect";
import {
	authenticateHandler,
	getOAuthProtectedResourceMetadataUrl,
	mcpAuthRouter,
	OAuthServer,
	requireBearerAuth,
} from "mcp-oauth-server";

import type { McpStorage } from "../storage/McpStorage";

export interface RemoteHandler {
	readonly handleFn: (request: IncomingMessage, response: ServerResponse) => void;
}

const oauthFields = [
	"client_id",
	"response_type",
	"redirect_uri",
	"code_challenge",
	"code_challenge_method",
	"state",
	"scope",
	"resource",
] as const;

const escapeHtmlFn = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");

const readFormValueFn = (candidate: unknown, field: string) => {
	if (typeof candidate !== "object" || candidate === null) return undefined;
	const value = Reflect.get(candidate, field);
	return typeof value === "string" ? value : undefined;
};

const trustLoopbackProxyFn = (address: string) =>
	address === "127.0.0.1" || address === "::1" || address.startsWith("::ffff:127.");

const renderConsentFn = (candidate: unknown, error?: string) => {
	const hidden = oauthFields
		.flatMap((field) => {
			const value = readFormValueFn(candidate, field);
			return value === undefined
				? []
				: [
						`<input type="hidden" name="${field}" value="${escapeHtmlFn(value)}">`,
					];
		})
		.join("");
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Allow access to Serakki</title>
<style>
:root { color-scheme: dark; font-family: ui-sans-serif, system-ui, sans-serif; background: #111014; color: #f5f2f7; }
body { min-height: 100vh; margin: 0; display: grid; place-items: center; padding: 32px; box-sizing: border-box; }
main { width: min(100%, 440px); }
h1 { margin: 0 0 18px; font-size: 2.25rem; line-height: 1.15; letter-spacing: -0.03em; }
p { margin: 0; color: #bbb3c2; line-height: 1.55; }
form { margin-top: 32px; }
label { display: block; margin-bottom: 10px; font-weight: 650; }
input[type=password] { width: 100%; box-sizing: border-box; border: 1px solid #4b4353; border-radius: 10px; padding: 14px; background: #1b181f; color: inherit; font: inherit; }
input[type=password]:focus { outline: 2px solid #ef4d88; outline-offset: 2px; }
.hint { margin-top: 10px; font-size: 0.9rem; }
button { width: 100%; margin-top: 24px; border: 0; border-radius: 10px; padding: 14px; background: #ef4d88; color: #fff; font: inherit; font-weight: 750; cursor: pointer; }
.error { margin-top: 24px; color: #ff8ba7; }
</style>
</head>
<body>
<main>
<h1>Allow access to your project?</h1>
<p>The app you're connecting can view and change the project currently open in Serakki.</p>
${error === undefined ? "" : `<p class="error">${escapeHtmlFn(error)}</p>`}
<form method="post" action="/api/oauth/confirm">
${hidden}
<label for="secret">Password from Serakki</label>
<input id="secret" type="password" name="secret" required autocomplete="current-password">
<p class="hint">Copy it from the Serakki window.</p>
<button type="submit" data-action="allow project access">Allow access</button>
</form>
</main>
</body>
</html>`;
};

export namespace createRemoteHandlerFx {
	export interface Props {
		readonly storage: Pick<McpStorage, "model" | "verifySecretFx">;
		readonly mcpHandlerFn: (request: IncomingMessage, response: ServerResponse) => void;
		readonly artworkImageHandlerFn: (
			request: IncomingMessage,
			response: ServerResponse,
		) => void;
		readonly boardScreenshotHandlerFn: (
			request: IncomingMessage,
			response: ServerResponse,
		) => void;
		readonly origin: URL;
		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
		) => Promise<Value>;
	}
}

/** Mounts OAuth and protected MCP routes over one existing Node HTTP listener. */
export const createRemoteHandlerFx = Effect.fn("createRemoteHandlerFx")(
	({
		storage,
		mcpHandlerFn,
		artworkImageHandlerFn,
		boardScreenshotHandlerFn,
		origin,
		runPromiseFn,
	}: createRemoteHandlerFx.Props) =>
		Effect.sync((): RemoteHandler => {
			const resourceUrl = new URL("/api/mcp", origin);
			const provider = new OAuthServer({
				model: storage.model,
				issuerUrl: new URL("/api/oauth", origin),
				authorizationUrl: new URL("/api/oauth/consent", origin),
				resourceServerUrl: resourceUrl,
				strictResource: false,
				scopesSupported: [
					"editor:mcp",
				],
				grantTypes: [
					"authorization_code",
					"refresh_token",
				],
				refreshTokenLifetime: 90 * 24 * 60 * 60,
				dynamicClientRegistration: true,
				errorHandler: (step, error) =>
					console.error(`Remote MCP OAuth ${step} failed.`, error),
			});
			const appFn = express();
			appFn.disable("x-powered-by");
			appFn.set("trust proxy", trustLoopbackProxyFn);
			appFn.get("/api/oauth/consent", (request, response) => {
				response.setHeader("Cache-Control", "no-store");
				response.status(200).type("html").send(renderConsentFn(request.query));
			});
			// Artwork images are intentionally public while this tunnel and project are open.
			appFn.get(/^\/api\/artworks\/[^/]+\/preview$/u, (request, response) =>
				artworkImageHandlerFn(request, response),
			);
			appFn.get(/^\/api\/artworks\/atlas$/u, (request, response) =>
				artworkImageHandlerFn(request, response),
			);
			appFn.get(/^\/api\/board\/screenshots\/[A-Za-z0-9_-]{32}\.png$/u, (request, response) =>
				boardScreenshotHandlerFn(request, response),
			);
			appFn.use(
				"/api/oauth/confirm",
				rateLimit({
					windowMs: 5 * 60 * 1_000,
					limit: 10,
					standardHeaders: "draft-8",
					legacyHeaders: false,
				}),
				express.urlencoded({
					extended: false,
				}),
				async (request, response, nextFn) => {
					if (request.method !== "POST") {
						nextFn();
						return;
					}
					const secret = readFormValueFn(request.body, "secret") ?? "";
					try {
						if (await runPromiseFn(storage.verifySecretFx(secret))) {
							Reflect.set(request, "serakkiMcpUser", "serakki-owner");
							nextFn();
							return;
						}
						response
							.status(401)
							.type("html")
							.send(
								renderConsentFn(
									request.body,
									"That password isn't right. Try the one shown in Serakki.",
								),
							);
					} catch (cause) {
						nextFn(cause);
					}
				},
				authenticateHandler({
					provider,
					getUser: (request) => {
						const user = Reflect.get(request, "serakkiMcpUser");
						return typeof user === "string" ? user : "";
					},
				}),
			);
			appFn.all(
				"/api/mcp",
				requireBearerAuth({
					verifier: provider,
					requiredScopes: [
						"editor:mcp",
					],
					resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resourceUrl),
					resource: resourceUrl,
				}),
				(request, response) => void mcpHandlerFn(request, response),
			);
			appFn.use(
				mcpAuthRouter({
					provider,
					baseUrl: new URL("/api/oauth", origin),
					resourceServerUrl: resourceUrl,
					resourceName: "Serakki Editor MCP",
					scopesSupported: [
						"editor:mcp",
					],
				}),
			);
			appFn.use((_request, response) =>
				response.status(404).type("text/plain").send("Not found"),
			);
			return {
				handleFn: appFn,
			};
		}),
);
