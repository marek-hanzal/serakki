import ngrok from "@ngrok/ngrok";
import { Deferred, Effect, Exit, FiberHandle, Scope } from "effect";

import type { McpTunnel } from "./McpTunnel";

const NgrokReconnectGraceMs = 10_000;

const createSafeNgrokErrorFn = (message: string, cause: unknown) => {
	const errorCode =
		typeof cause === "object" &&
		cause !== null &&
		"errorCode" in cause &&
		typeof cause.errorCode === "string" &&
		/^ERR_NGROK_\d+$/.test(cause.errorCode)
			? cause.errorCode
			: undefined;
	return new Error(`${message}${errorCode === undefined ? "." : ` (${errorCode}).`}`);
};

/** Creates the optional ngrok transport without opening a public endpoint. */
export const createNgrokEditorMcpTunnelFx = Effect.sync(
	(): McpTunnel => ({
		openFx: ({ authtoken, domain, port }) =>
			Effect.uninterruptibleMask((restoreFx) =>
				Effect.gen(function* () {
					const reconnectScope = yield* Scope.make();
					const closed = yield* Deferred.make<void>();
					const runReconnectFn = yield* FiberHandle.makeRuntime<never, never>().pipe(
						Effect.provideService(Scope.Scope, reconnectScope),
					);
					return yield* Effect.gen(function* () {
						// Native forward cannot be cancelled; join it before restoring interruption.
						const listener = yield* Effect.tryPromise({
							try: () =>
								ngrok.forward({
									addr: `127.0.0.1:${port}`,
									authtoken,
									domain,
									onStatusChange: (status) => {
										if (status === "connected") {
											runReconnectFn(Effect.void);
											return;
										}
										if (status !== "closed") return;
										runReconnectFn(
											Deferred.succeed(closed, undefined).pipe(
												Effect.delay(NgrokReconnectGraceMs),
											),
										);
									},
									forwards_to: "serakki-editor-mcp",
								}),
							catch: (cause) =>
								createSafeNgrokErrorFn(
									"ngrok could not open the Remote MCP tunnel",
									cause,
								),
						});
						const closeFx = yield* Effect.cached(
							Scope.close(reconnectScope, Exit.void).pipe(
								Effect.andThen(
									Effect.tryPromise({
										try: () => listener.close(),
										catch: (cause) =>
											createSafeNgrokErrorFn(
												"ngrok could not close the Remote MCP tunnel",
												cause,
											),
									}),
								),
								Effect.uninterruptible,
							),
						);
						return yield* restoreFx(
							Effect.try({
								try: () => {
									const candidate = listener.url();
									if (candidate === null)
										throw new Error(
											"ngrok started without publishing an endpoint URL.",
										);
									const url = new URL(candidate);
									if (url.protocol !== "https:")
										throw new Error("ngrok did not publish an HTTPS endpoint.");
									if (url.hostname !== domain)
										throw new Error(
											"ngrok published an unexpected endpoint domain.",
										);
									return {
										url,
										closedFx: Deferred.await(closed),
										closeFx,
									};
								},
								catch: (cause) =>
									createSafeNgrokErrorFn(
										"ngrok could not open the Remote MCP tunnel",
										cause,
									),
							}),
						).pipe(Effect.onError(() => closeFx.pipe(Effect.ignore)));
					}).pipe(Effect.onError(() => Scope.close(reconnectScope, Exit.void)));
				}),
			),
	}),
);
