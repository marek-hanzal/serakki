import { it } from "@effect/vitest";
import { Cause, Clock, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, expect } from "vitest";
import { publishWebFx } from "~/web-deployment/fx/publishWebFx";
import { checksumFn, createFixtureFn } from "./publishWebFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.effect.each([
	"ECONNRESET",
	"TimeoutError",
] as const)(
	"reopens the entire upload after %s without counting the failed attempt as confirmed",
	(reason) =>
		Effect.scoped(
			Effect.gen(function* () {
				const current = yield* Effect.promise(() => createFixtureFn());
				fixture = current;
				const content = "synthetic bundle\n".repeat(20_000);
				current.files.get("site")?.set("assets/main.js", content);
				yield* Effect.promise(current.writeFilesFn);
				current.prepopulateFn();
				current.remote.delete("/serakki-dev-site/assets/main.js");
				let attempts = 0;
				let partialBytes = 0;
				let retryFn = () => {};
				const retry = new Promise<void>((resolveFn) => {
					retryFn = resolveFn;
				});
				const run = yield* publishWebFx({
					config: current.config,
					apiKey: "account-secret",
					logFn: (message) => {
						current.logs.push(message);
						if (message.includes("Retrying attempt")) retryFn();
					},
					requestFn: async (input, init) => {
						if (init?.method === "PUT" && String(input).endsWith("/assets/main.js")) {
							attempts += 1;
							if (attempts === 1) {
								if (!(init.body instanceof ReadableStream))
									throw new Error("Expected stream");
								const reader = init.body.getReader();
								const chunk = await reader.read();
								partialBytes = chunk.value?.byteLength ?? 0;
								await reader.cancel();
								if (reason === "TimeoutError")
									throw new DOMException("zone-secret", reason);
								throw new TypeError("account-secret", {
									cause: {
										code: reason,
									},
								});
							}
						}
						return current.requestFn(input, init);
					},
				}).pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				yield* Effect.promise(() => retry);
				expect(attempts).toBe(1);
				expect(partialBytes).toBeGreaterThan(0);
				expect(partialBytes).toBeLessThan(Buffer.byteLength(content));
				yield* TestClock.adjust(1_250);
				yield* Fiber.join(run);
				expect(attempts).toBe(2);
				expect(
					current.remote.get("/serakki-dev-site/assets/main.js")?.body.toString(),
				).toBe(content);
				expect(current.logs).toContainEqual(
					expect.stringContaining(
						`site: uploaded 1 files / ${Buffer.byteLength(content)} bytes`,
					),
				);
				expect(current.logs.join("\n")).toContain(
					reason === "TimeoutError" ? "timeout after 120s" : reason,
				);
				expect(current.logs.join("\n")).toContain("assets/main.js");
				expect(current.logs.join("\n")).not.toContain("account-secret");
				expect(current.logs.join("\n")).not.toContain("zone-secret");
			}),
		),
);

it.effect.each([
	"seconds",
	"date",
] as const)(
	"honors Retry-After as %s and releases the rejected response before replaying the file",
	(format) =>
		Effect.scoped(
			Effect.gen(function* () {
				const current = yield* Effect.promise(() => createFixtureFn());
				fixture = current;
				current.prepopulateFn();
				current.remote.delete("/serakki-dev-site/assets/main.js");
				const now = yield* Clock.currentTimeMillis;
				let attempts = 0;
				let cancelled = false;
				let retryFn = () => {};
				const retry = new Promise<void>((resolveFn) => {
					retryFn = resolveFn;
				});
				const run = yield* publishWebFx({
					config: current.config,
					apiKey: "account-secret",
					logFn: (message) => {
						if (message.includes("Retrying attempt")) retryFn();
					},
					requestFn: async (input, init) => {
						if (init?.method === "PUT") {
							attempts += 1;
							if (attempts === 1)
								return new Response(
									new ReadableStream({
										cancel() {
											cancelled = true;
										},
									}),
									{
										status: 429,
										headers: {
											"Retry-After":
												format === "seconds"
													? "60"
													: new Date(now + 60_000).toUTCString(),
										},
									},
								);
						}
						return current.requestFn(input, init);
					},
				}).pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				yield* Effect.promise(() => retry);
				expect(cancelled).toBe(true);
				yield* TestClock.adjust(59_999);
				expect(attempts).toBe(1);
				yield* TestClock.adjust(1);
				yield* Fiber.join(run);
				expect(attempts).toBe(2);
			}),
		),
);

it.effect.each([
	"resolve",
	"read",
	"list",
	"purge",
	"delete",
] as const)("recovers a transient %s failure without restarting the publication", (stage) =>
	Effect.scoped(
		Effect.gen(function* () {
			const current = yield* Effect.promise(() => createFixtureFn());
			fixture = current;
			current.prepopulateFn();
			const obsolete = `/serakki-dev-public/project/assets/${checksumFn("obsolete")}.avif`;
			current.remote.set(obsolete, {
				body: Buffer.from("obsolete"),
				checksum: null,
			});
			const paths = {
				resolve: "/storagezone/1",
				read: "/storagezone/1",
				list: "/serakki-dev-site/",
				purge: "/pullzone/101/purgeCache",
				delete: obsolete,
			};
			let attempts = 0;
			let retryFn = () => {};
			const retry = new Promise<void>((resolveFn) => {
				retryFn = resolveFn;
			});
			const run = yield* publishWebFx({
				config: current.config,
				apiKey: "account-secret",
				logFn: (message) => {
					if (message.includes("Retrying attempt")) retryFn();
				},
				requestFn: async (input, init) => {
					if (new URL(String(input)).pathname === paths[stage]) {
						attempts += 1;
						if (attempts === 1) {
							if (stage === "read")
								return new Response(
									new ReadableStream({
										pull(controller) {
											controller.error(
												new TypeError("lost response", {
													cause: {
														code: "ECONNRESET",
													},
												}),
											);
										},
									}),
								);
							return new Response(null, {
								status: 503,
							});
						}
					}
					return current.requestFn(input, init);
				},
			}).pipe(
				Effect.forkScoped({
					startImmediately: true,
				}),
			);
			yield* Effect.promise(() => retry);
			yield* TestClock.adjust(1_250);
			yield* Fiber.join(run);
			expect(attempts).toBe(2);
			expect(current.remote.has(obsolete)).toBe(false);
			expect(current.events.some(({ method }) => method === "PUT")).toBe(false);
		}),
	),
);

it.effect.each([
	"exhaust",
	"interrupt",
	"forbidden",
] as const)("keeps publication closed when upload retries %s", (outcome) =>
	Effect.scoped(
		Effect.gen(function* () {
			const current = yield* Effect.promise(() => createFixtureFn());
			fixture = current;
			const retries = Array.from(
				{
					length: 4,
				},
				() => {
					let resolveFn = () => {};
					const promise = new Promise<void>((resolve) => {
						resolveFn = resolve;
					});
					return {
						promise,
						resolveFn,
					};
				},
			);
			let retryIndex = 0;
			let attempts = 0;
			const path = `/serakki-dev-premium/premium-project/assets/${checksumFn("premium media")}.avif`;
			const run = yield* publishWebFx({
				config: current.config,
				apiKey: "account-secret",
				logFn: (message) => {
					current.logs.push(message);
					if (message.includes("Retrying attempt")) retries[retryIndex++]?.resolveFn();
				},
				requestFn: async (input, init) => {
					if (new URL(String(input)).pathname === path) {
						attempts += 1;
						return new Response(null, {
							status: outcome === "forbidden" ? 403 : 503,
						});
					}
					return current.requestFn(input, init);
				},
			}).pipe(
				Effect.forkScoped({
					startImmediately: true,
				}),
			);
			if (outcome === "exhaust") {
				for (const retry of retries) {
					yield* Effect.promise(() => retry.promise);
					yield* TestClock.adjust(10_000);
				}
			} else if (outcome === "interrupt") {
				yield* Effect.promise(() => retries[0].promise);
				yield* Fiber.interrupt(run);
			}
			const exit = yield* Fiber.await(run);
			expect(Exit.isFailure(exit)).toBe(true);
			expect(attempts).toBe(outcome === "exhaust" ? 5 : 1);
			if (outcome === "exhaust" && Exit.isFailure(exit))
				expect(Cause.pretty(exit.cause)).toContain("Giving up after 5 attempts");
			const writes = current.events.filter(({ method }) => method !== "GET");
			expect(
				writes.some(
					({ path }) =>
						path.endsWith(".html") ||
						path.endsWith("/pack.json") ||
						path.includes("publication-receipts") ||
						path.startsWith("/pullzone/"),
				),
			).toBe(false);
			const logs = [
				...current.logs,
			];
			yield* TestClock.adjust(60_000);
			expect(attempts).toBe(outcome === "exhaust" ? 5 : 1);
			expect(current.logs).toEqual(logs);
		}),
	),
);
