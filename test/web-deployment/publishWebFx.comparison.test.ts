import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { publishWebFx } from "~/web-deployment/fx/publishWebFx";
import { createFixtureFn } from "./publishWebFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it("cancels a sibling's pending JSON body before rejecting a failed parallel comparison", async () => {
	const current = await createFixtureFn();
	fixture = current;
	let arriveFn: () => void = () => {};
	const arrived = new Promise<void>((resolveFn) => {
		arriveFn = resolveFn;
	});
	let cancelled = false;
	const logs: string[] = [];
	await expect(
		Effect.runPromise(
			publishWebFx({
				config: current.config,
				apiKey: "fixture-account",
				logFn: (message) => {
					logs.push(message);
				},
				requestFn: async (input, init) => {
					const url = new URL(String(input));
					if (url.pathname === "/serakki-dev-my/") {
						return new Response(
							new ReadableStream<Uint8Array>({
								pull(controller) {
									controller.enqueue(new TextEncoder().encode("["));
									arriveFn();
									return new Promise<void>(() => {});
								},
								cancel() {
									cancelled = true;
								},
							}),
						);
					}
					if (url.pathname === "/serakki-dev-site/") {
						await arrived;
						return new Response(null, {
							status: 401,
						});
					}
					return current.requestFn(input, init);
				},
			}),
		),
	).rejects.toThrow("List site storage failed (HTTP 401)");
	expect(cancelled).toBe(true);
	expect(logs.some((message) => message.startsWith("Comparing Bunny my: stopped"))).toBe(true);
	expect(current.events.every(({ method }) => method === "GET")).toBe(true);
});

it("admits at most four storage comparisons globally before any publication", async () => {
	const current = await createFixtureFn();
	fixture = current;
	let active = 0;
	let maximum = 0;
	let releaseFn: () => void = () => {};
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	await Effect.runPromise(
		publishWebFx({
			config: current.config,
			apiKey: "fixture-account",
			planOnly: true,
			logFn: () => {},
			requestFn: async (input, init) => {
				active += 1;
				maximum = Math.max(maximum, active);
				if (active === 4) releaseFn();
				try {
					await gate;
					return await current.requestFn(input, init);
				} finally {
					active -= 1;
				}
			},
		}),
	);
	expect(maximum).toBe(4);
	expect(active).toBe(0);
	expect(current.events.every(({ method }) => method === "GET")).toBe(true);
});
