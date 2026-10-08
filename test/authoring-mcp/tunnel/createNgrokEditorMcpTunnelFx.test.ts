import ngrok, { type Listener } from "@ngrok/ngrok";
import { Deferred, Effect, Exit, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";

import { createNgrokEditorMcpTunnelFx } from "~/authoring-mcp/tunnel/createNgrokEditorMcpTunnelFx";

const ReconnectGraceMs = 10_000;

const createListener = (methods: Pick<Listener, "url" | "join" | "close">): Listener => ({
	url: methods.url,
	join: methods.join,
	close: methods.close,
	proto: () => "https",
	labels: () => ({}),
	id: () => "test-listener",
	forwardsTo: () => "127.0.0.1:32310",
	metadata: () => "",
	forward: async () => undefined,
});

vi.mock("@ngrok/ngrok", () => ({
	default: {
		forward: vi.fn(),
	},
}));

describe("createNgrokEditorMcpTunnelFx", () => {
	it.effect(
		"joins interrupted native acquisition and closes its late listener exactly once",
		() =>
			Effect.gen(function* () {
				const started = yield* Deferred.make<void>();
				let publishListenerFn: ((listener: Listener) => void) | undefined;
				const pending = new Promise<Listener>((resolveFn) => {
					publishListenerFn = resolveFn;
				});
				vi.mocked(ngrok.forward).mockImplementation(() => {
					Effect.runSync(Deferred.succeed(started, undefined));
					return pending;
				});
				let settleCloseFn: (() => void) | undefined;
				const close = vi.fn(
					() =>
						new Promise<void>((resolveFn) => {
							settleCloseFn = resolveFn;
						}),
				);
				const url = vi.fn(() => "https://stable-example.ngrok-free.app");
				const tunnel = yield* createNgrokEditorMcpTunnelFx;
				const opening = yield* tunnel
					.openFx({
						authtoken: "ngrok-token",
						domain: "stable-example.ngrok-free.app",
						port: 32_310,
					})
					.pipe(Effect.forkChild);
				yield* Deferred.await(started);
				const interrupted = yield* Fiber.interrupt(opening).pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				expect(interrupted.pollUnsafe()).toBeUndefined();
				publishListenerFn?.(
					createListener({
						url,
						close,
						join: async () => undefined,
					}),
				);
				yield* Effect.promise(() => pending);
				yield* Effect.yieldNow;
				expect(close).toHaveBeenCalledOnce();
				expect(url).not.toHaveBeenCalled();
				expect(interrupted.pollUnsafe()).toBeUndefined();
				settleCloseFn?.();
				yield* Fiber.join(interrupted);
				expect(Exit.isFailure(yield* Fiber.await(opening))).toBe(true);
				expect(close).toHaveBeenCalledOnce();
			}),
	);

	it.each([
		{
			label: "throwing URL getter",
			url: () => {
				throw new Error("native URL failure");
			},
		},
		{
			label: "malformed URL",
			url: () => "invalid endpoint",
		},
		{
			label: "missing URL",
			url: () => null,
		},
		{
			label: "insecure URL",
			url: () => "http://stable-example.ngrok-free.app",
		},
		{
			label: "different domain",
			url: () => "https://different-example.ngrok-free.app",
		},
	])("closes the acquired listener after $label admission fails", async ({ url }) => {
		const close = vi.fn(async () => undefined);
		vi.mocked(ngrok.forward).mockResolvedValue(
			createListener({
				url,
				close,
				join: async () => undefined,
			}),
		);
		const tunnel = Effect.runSync(createNgrokEditorMcpTunnelFx);
		const exit = await Effect.runPromiseExit(
			tunnel.openFx({
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port: 32_310,
			}),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		expect(close).toHaveBeenCalledOnce();
	});

	it("forwards the application's existing loopback port", async () => {
		vi.mocked(ngrok.forward).mockResolvedValue(
			createListener({
				url: () => "https://stable-example.ngrok-free.app",
				join: vi.fn(() => new Promise<void>(() => undefined)),
				close: vi.fn(async () => undefined),
			}),
		);
		const tunnel = Effect.runSync(createNgrokEditorMcpTunnelFx);

		const session = await Effect.runPromise(
			tunnel.openFx({
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port: 32_310,
			}),
		);

		expect(ngrok.forward).toHaveBeenCalledWith(
			expect.objectContaining({
				addr: "127.0.0.1:32310",
				domain: "stable-example.ngrok-free.app",
			}),
		);
		await Effect.runPromise(session.closeFx);
	});

	it("does not expose a rejected authtoken through the tunnel error", async () => {
		const authtoken = "canary-secret-ngrok-token";
		vi.mocked(ngrok.forward).mockRejectedValue(new Error(`Your authtoken: ${authtoken}`));
		const tunnel = Effect.runSync(createNgrokEditorMcpTunnelFx);

		const failure = await Effect.runPromise(
			Effect.flip(
				tunnel.openFx({
					authtoken,
					domain: "stable-example.ngrok-free.app",
					port: 32_310,
				}),
			),
		);

		expect(failure).toBeInstanceOf(Error);
		if (!(failure instanceof Error)) throw new Error("Expected the tunnel to fail.");
		expect(failure.message).toBe("ngrok could not open the Remote MCP tunnel.");
		expect(failure.message).not.toContain(authtoken);
	});

	it.effect("settles listener closure only after the reconnect grace period", () =>
		Effect.gen(function* () {
			const join = vi.fn(() => Promise.reject(new Error("Listener is not joinable")));
			const close = vi.fn();
			vi.mocked(ngrok.forward).mockResolvedValue(
				createListener({
					url: () => "https://stable-example.ngrok-free.app",
					join,
					close: async () => {
						close();
					},
				}),
			);
			const tunnel = yield* createNgrokEditorMcpTunnelFx;
			const session = yield* tunnel.openFx({
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port: 32_310,
			});
			const closed = yield* session.closedFx.pipe(Effect.forkChild);
			const options = vi.mocked(ngrok.forward).mock.calls[0]?.[0];
			if (typeof options !== "object") throw new Error("Expected ngrok options.");
			options.onStatusChange?.("closed");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(ReconnectGraceMs - 1);
			expect(closed.pollUnsafe()).toBeUndefined();
			yield* TestClock.adjust(1);

			yield* Fiber.join(closed);
			expect(join).not.toHaveBeenCalled();
			yield* session.closeFx;
			expect(close).toHaveBeenCalledOnce();
		}),
	);

	it.effect("interrupts the stale grace period when ngrok reconnects", () =>
		Effect.gen(function* () {
			const close = vi.fn();
			vi.mocked(ngrok.forward).mockResolvedValue(
				createListener({
					url: () => "https://stable-example.ngrok-free.app",
					join: vi.fn(() => Promise.reject(new Error("Listener is not joinable"))),
					close: async () => {
						close();
					},
				}),
			);
			const tunnel = yield* createNgrokEditorMcpTunnelFx;
			const session = yield* tunnel.openFx({
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port: 32_310,
			});
			const closed = yield* session.closedFx.pipe(Effect.forkChild);
			const options = vi.mocked(ngrok.forward).mock.calls[0]?.[0];
			if (typeof options !== "object") throw new Error("Expected ngrok options.");

			options.onStatusChange?.("closed");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(ReconnectGraceMs - 1);
			options.onStatusChange?.("closed");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(ReconnectGraceMs - 1);
			expect(closed.pollUnsafe()).toBeUndefined();
			options.onStatusChange?.("connected");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(1);
			expect(closed.pollUnsafe()).toBeUndefined();
			options.onStatusChange?.("closed");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(ReconnectGraceMs);

			yield* Fiber.join(closed);
			expect(close).not.toHaveBeenCalled();
			yield* session.closeFx;
		}),
	);

	it.effect("interrupts reconnect scheduling before reporting close failures", () =>
		Effect.gen(function* () {
			const closeError = Object.assign(new Error("secret native close failure"), {
				errorCode: "ERR_NGROK_999",
			});
			vi.mocked(ngrok.forward).mockResolvedValue(
				createListener({
					url: () => "https://stable-example.ngrok-free.app",
					join: vi.fn(() => Promise.reject(new Error("Listener is not joinable"))),
					close: vi.fn(() => Promise.reject(closeError)),
				}),
			);
			const tunnel = yield* createNgrokEditorMcpTunnelFx;
			const session = yield* tunnel.openFx({
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port: 32_310,
			});
			const closed = yield* session.closedFx.pipe(Effect.forkChild);
			const options = vi.mocked(ngrok.forward).mock.calls[0]?.[0];
			if (typeof options !== "object") throw new Error("Expected ngrok options.");
			options.onStatusChange?.("closed");
			yield* Effect.yieldNow;

			const result = yield* session.closeFx.pipe(Effect.result);
			expect(Result.isFailure(result)).toBe(true);
			if (Result.isFailure(result)) {
				expect(result.failure).toEqual(
					new Error("ngrok could not close the Remote MCP tunnel (ERR_NGROK_999)."),
				);
			}
			yield* TestClock.adjust(ReconnectGraceMs);
			expect(closed.pollUnsafe()).toBeUndefined();
			yield* Fiber.interrupt(closed);
		}),
	);
});
