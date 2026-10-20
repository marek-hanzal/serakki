// @vitest-environment jsdom
import { expect } from "vitest";
import { it } from "@effect/vitest";
import { Deferred, Effect } from "effect";

import { createFixtureFn } from "./createAuthMailFx.test/fixture";

it("sends the native code and gives a later delivery a fresh identity even when its digits repeat", async () => {
	const fixture = await createFixtureFn();
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	const [first, second] = fixture.accepted;
	expect(first.body).toEqual(second.body);
	expect(first.headers.get("idempotency-key")).toMatch(/^auth\/[a-f0-9-]{36}$/);
	expect(second.headers.get("idempotency-key")).not.toBe(first.headers.get("idempotency-key"));
	expect(
		[
			...first.headers.values(),
		].join(" "),
	).not.toContain(fixture.message.email);
	expect(
		[
			...first.headers.values(),
		].join(" "),
	).not.toContain(fixture.message.otp);
	expect(first.body.text).toContain(fixture.message.otp);
});

it("sanitizes permanent transport failures and rejects malformed delivery acknowledgements", async () => {
	const fixture = await createFixtureFn();
	for (const response of [
		new Response(null, {
			status: 401,
		}),
		Response.json({
			unexpected: true,
		}),
	]) {
		const attempts = fixture.fetchFn.mock.calls.length;
		fixture.fetchFn.mockResolvedValueOnce(response);
		expect(
			await Effect.runPromise(fixture.mail.sendFx(fixture.message).pipe(Effect.result)),
		).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(fixture.fetchFn).toHaveBeenCalledTimes(attempts + 1);
	}
	fixture.fetchFn.mockRejectedValueOnce(
		new TypeError(`Lost response for ${fixture.message.otp}`),
	);
	const failed = await Effect.runPromise(
		fixture.mail.sendFx(fixture.message).pipe(Effect.result),
	);
	expect(failed).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(JSON.stringify(failed)).not.toContain(fixture.message.otp);
});

it("forwards the caller's cancellation into mail transport", async () => {
	const fixture = await createFixtureFn();
	const controller = new AbortController();
	const started = Effect.runSync(Deferred.make<void>());
	let signal: AbortSignal | null | undefined;
	fixture.fetchFn.mockImplementationOnce((_input, init) => {
		signal = init?.signal;
		Effect.runSync(Deferred.succeed(started, undefined));
		return new Promise((_resolve, reject) =>
			signal?.addEventListener("abort", () => reject(signal?.reason), {
				once: true,
			}),
		);
	});
	const pending = Effect.runPromise(
		fixture.mail
			.sendFx({
				...fixture.message,
				signal: controller.signal,
			})
			.pipe(Effect.result),
	);
	await Effect.runPromise(Deferred.await(started));
	controller.abort();
	expect(await pending).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(signal?.aborted).toBe(true);
});
