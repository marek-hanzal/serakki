// @vitest-environment jsdom
import { expect } from "vitest";
import { it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { createFixtureFn, origin } from "./createAuthMailFx.test/fixture";

it("sends the native public link unchanged and deduplicates repeated delivery without leaking token identity into headers", async () => {
	const fixture = await createFixtureFn();
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	const [first, second] = fixture.accepted;
	expect(first.body).toEqual(second.body);
	expect(first.headers.get("idempotency-key")).toMatch(/^auth\/[a-f0-9]{64}$/);
	expect(second.headers.get("idempotency-key")).toBe(first.headers.get("idempotency-key"));
	expect(
		[
			...first.headers.values(),
		].join(" "),
	).not.toContain(fixture.message.email);
	expect(
		[
			...first.headers.values(),
		].join(" "),
	).not.toContain(fixture.message.token);
	expect(first.body.text).toContain(fixture.message.url);
	expect(first.body.html).toContain("https://cdn.dev.serakki.test/media/serakki-mail-portal.png");
	expect(first.body.html).not.toContain(`${origin}/media/`);
	expect(
		Array.from(
			new DOMParser()
				.parseFromString(String(first.body.html), "text/html")
				.querySelectorAll("a"),
			(link) => link.getAttribute("href"),
		),
	).toEqual([
		fixture.message.url,
		fixture.message.url,
	]);
	expect(first.body.subject).toBe("Confirm your email — Serakki Dev");
	expect(first.body.from).toBe("Serakki Dev <auth@dev.serakki.test>");
	const next = new URL(fixture.message.url);
	next.searchParams.set("token", "another-token");
	await Effect.runPromise(
		fixture.mail.sendFx({
			...fixture.message,
			url: next.href,
			token: "another-token",
		}),
	);
	expect(fixture.accepted[2].headers.get("idempotency-key")).not.toBe(
		first.headers.get("idempotency-key"),
	);
});

it("escapes the sender identity before inserting it into the HTML document", async () => {
	const fixture = await createFixtureFn({
		name: 'Serakki <img src="x" onerror="alert(1)"> & friends',
	});
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	const document = new DOMParser().parseFromString(
		String(fixture.accepted[0].body.html),
		"text/html",
	);
	expect(document.querySelector("img, script, [onerror]")).toBeNull();
	expect(document.body.textContent).toContain(
		'Serakki <img src="x" onerror="alert(1)"> & friends',
	);
});

it("rejects recipient, token, provider and callback substitutions before any mail transport", async () => {
	const fixture = await createFixtureFn();
	for (const message of [
		{
			...fixture.message,
			email: "not-an-email",
		},
		{
			...fixture.message,
			token: "substituted-token",
		},
		{
			...fixture.message,
			url: fixture.message.url.replace(origin, "https://foreign.test"),
		},
		{
			...fixture.message,
			url: fixture.message.url.replace("magic-link/verify", "sign-out"),
		},
		{
			...fixture.message,
			url: fixture.message.url.replaceAll(
				encodeURIComponent(origin),
				encodeURIComponent("https://foreign.test"),
			),
		},
	]) {
		const result = await Effect.runPromise(fixture.mail.sendFx(message).pipe(Effect.result));
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "link",
			},
		});
	}
	expect(fixture.fetchFn).not.toHaveBeenCalled();
});

it("reports sanitized transport failure and keeps the same deduplication key after a lost response", async () => {
	const fixture = await createFixtureFn();
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	for (const response of [
		new Response(null, {
			status: 401,
		}),
		new Response(null, {
			status: 500,
		}),
		Response.json(
			{
				name: "concurrent_idempotent_requests",
			},
			{
				status: 409,
			},
		),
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
		new TypeError(`Lost response for ${fixture.message.url}`),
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
	expect(JSON.stringify(failed)).not.toContain(fixture.message.token);
	await Effect.runPromise(fixture.mail.sendFx(fixture.message));
	expect(fixture.accepted[0]).toEqual(fixture.accepted[1]);
});

it.effect("bounds transport to four seconds and aborts its in-flight fetch", () =>
	Effect.gen(function* () {
		const fixture = yield* Effect.promise(() => createFixtureFn());
		const started = yield* Deferred.make<void>();
		let signal: AbortSignal | null | undefined;
		fixture.fetchFn.mockImplementationOnce((_input, init) => {
			signal = init?.signal;
			Effect.runSync(Deferred.succeed(started, undefined));
			return new Promise<Response>(() => undefined);
		});
		const fiber = yield* fixture.mail
			.sendFx(fixture.message)
			.pipe(Effect.result, Effect.forkChild);
		yield* Deferred.await(started);
		yield* TestClock.adjust(3_999);
		expect(signal?.aborted).toBe(false);
		yield* TestClock.adjust(1);
		expect(yield* Fiber.join(fiber)).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(signal?.aborted).toBe(true);
	}),
);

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
