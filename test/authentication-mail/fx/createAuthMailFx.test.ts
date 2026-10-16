import { expect } from "vitest";
import { it } from "@effect/vitest";
import { Clock, Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { SignJWT } from "jose";
import { origin, secret, createFixtureFn } from "./createAuthMailFx.test/fixture";

it("keeps duplicate signed events byte-identical for Resend and preserves the original managed link through our domain", async () => {
	const fixture = await createFixtureFn();
	for (let attempt = 0; attempt < 2; attempt++)
		expect(
			(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn())))
				.status,
		).toBe(204);
	const [first, second] = fixture.accepted;
	expect(first.body).toEqual(second.body);
	expect(first.headers.get("idempotency-key")).toBe("neon-auth/event-identity");
	expect(second.headers.get("idempotency-key")).toBe(first.headers.get("idempotency-key"));
	expect(first.headers.get("authorization")).toBe("Bearer restricted-synthetic-key");
	expect(first.body.from).toBe("Serakki Dev <auth@dev.serakki.test>");
	expect(first.body.subject).toBe("Confirm your email — Serakki Dev");
	const text = String(first.body.text);
	const link = new URL(text.split("\n").find((line) => line.startsWith("https://")) ?? "");
	expect(link.origin).toBe(origin);
	expect(text).not.toContain("managed.neon.test");
	const opened = await Effect.runPromise(fixture.mail.openLinkFx(new Request(link)));
	expect(opened.status).toBe(302);
	expect(opened.headers.get("location")).toBe(fixture.event.event_data.link_url);
	expect(opened.headers.get("cache-control")).toBe("no-store");
	expect(opened.headers.get("referrer-policy")).toBe("no-referrer");
	expect(fixture.fetchFn).toHaveBeenCalledTimes(3); // JWKS once, two idempotent mail submissions; opening never consumes a token.
});

it("rejects unsigned, altered, stale and identity-mismatched webhooks before sending email", async () => {
	const fixture = await createFixtureFn();
	const signed = await fixture.requestFn();
	const altered = new Request(signed.url, {
		method: "POST",
		headers: signed.headers,
		body: JSON.stringify({
			...fixture.event,
			user: {
				email: "attacker@example.test",
			},
		}),
	});
	const requests = [
		new Request(signed.url, {
			method: "POST",
			body: JSON.stringify(fixture.event),
		}),
		altered,
		await fixture.requestFn({
			timestamp: String(Date.now() - 360_000),
		}),
		await fixture.requestFn({
			timestamp: String(Date.now() + 360_000),
		}),
		await fixture.requestFn({
			eventId: "different-idempotency-key",
		}),
	];
	for (const request of requests)
		expect((await Effect.runPromise(fixture.mail.handleWebhookFx(request))).status).toBe(403);
	expect(fixture.accepted).toHaveLength(0);
});

it("rejects another Auth origin, foreign callbacks, expired payloads and oversized bodies without mail or token use", async () => {
	const fixture = await createFixtureFn();
	const original = fixture.event.event_data.link_url;
	for (const value of [
		original.replace("managed.neon.test", "other.neon.test"),
		original.replace(encodeURIComponent(origin), encodeURIComponent("https://foreign.test")),
		original.replace("/magic-link/verify", "/get-session"),
	]) {
		fixture.event.event_data.link_url = value;
		expect(
			(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn())))
				.status,
		).toBe(400);
	}
	fixture.event.event_data.link_url = original;
	fixture.event.event_data.expires_at = new Date(Date.now() - 1000).toISOString();
	expect(
		(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn()))).status,
	).toBe(400);
	expect(
		(
			await Effect.runPromise(
				fixture.mail.handleWebhookFx(
					await fixture.requestFn({
						raw: "x".repeat(32_769),
					}),
				),
			)
		).status,
	).toBe(400);
	expect(fixture.accepted).toHaveLength(0);
});

it("returns a retryable failure when Resend rejects or its response is lost, then retains the same idempotency key", async () => {
	const fixture = await createFixtureFn();
	await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn()));
	for (const response of [
		new Response(null, {
			status: 429,
		}),
		new Response(null, {
			status: 503,
		}),
		Response.json({
			unexpected: true,
		}),
	]) {
		fixture.fetchFn.mockResolvedValueOnce(response);
		expect(
			(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn())))
				.status,
		).toBe(503);
	}
	fixture.fetchFn.mockRejectedValueOnce(new TypeError("Response lost"));
	expect(
		(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn()))).status,
	).toBe(503);
	expect(
		(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn()))).status,
	).toBe(204);
	expect(fixture.accepted[0].body).toEqual(fixture.accepted[1].body);
	expect(fixture.accepted[0].headers.get("idempotency-key")).toBe(
		fixture.accepted[1].headers.get("idempotency-key"),
	);
});

it("rejects forged link envelopes and sends a signed expired registration link to its matching outcome", async () => {
	const fixture = await createFixtureFn();
	const now = await Effect.runPromise(Clock.currentTimeMillis);
	const token = await new SignJWT({
		url: fixture.event.event_data.link_url,
	})
		.setProtectedHeader({
			alg: "HS256",
		})
		.setIssuer(origin)
		.setAudience("serakki-auth-mail")
		.setExpirationTime(Math.floor(now / 1000) - 1)
		.sign(new TextEncoder().encode(secret));
	const link = new URL("/api/auth/link", origin);
	link.searchParams.set("link", token);
	const expired = await Effect.runPromise(fixture.mail.openLinkFx(new Request(link)));
	expect(expired.headers.get("location")).toBe(`${origin}/register/link-expired`);
	link.searchParams.set("link", `${token}x`);
	expect((await Effect.runPromise(fixture.mail.openLinkFx(new Request(link)))).status).toBe(400);
	expect(fixture.fetchFn).not.toHaveBeenCalled();
});

it("retries transient JWKS transport failures without sending unauthenticated mail", async () => {
	for (const mode of [
		"network",
		"status",
	] as const) {
		const fixture = await createFixtureFn();
		if (mode === "network")
			fixture.fetchFn.mockRejectedValueOnce(new TypeError("JWKS unavailable"));
		else
			fixture.fetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
		expect(
			(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn())))
				.status,
		).toBe(503);
		expect(fixture.accepted).toHaveLength(0);
		expect(
			(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn())))
				.status,
		).toBe(204);
	}
});

it("admits configured local preview callbacks while keeping the email link on the public domain", async () => {
	const preview = "https://serakki.localhost:1355";
	const fixture = await createFixtureFn({
		callbackOrigins: [
			preview,
		],
	});
	fixture.event.event_data.link_url = fixture.event.event_data.link_url.replaceAll(
		encodeURIComponent(origin),
		encodeURIComponent(preview),
	);
	expect(
		(await Effect.runPromise(fixture.mail.handleWebhookFx(await fixture.requestFn()))).status,
	).toBe(204);
	const link = new URL(
		String(fixture.accepted[0].body.text)
			.split("\n")
			.find((line) => line.startsWith("https://")) ?? "",
	);
	expect(link.origin).toBe(origin);
	expect(
		(await Effect.runPromise(fixture.mail.openLinkFx(new Request(link)))).headers.get(
			"location",
		),
	).toBe(fixture.event.event_data.link_url);
});

it.effect("bounds mail transport to four seconds and aborts the in-flight Resend call", () =>
	Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		const fixture = yield* Effect.promise(() =>
			createFixtureFn({
				now,
			}),
		);
		const request = yield* Effect.promise(() => fixture.requestFn());
		// Warm JWKS before holding the transport, so this proof isolates Resend cancellation.
		yield* fixture.mail.handleWebhookFx(request);
		const started = yield* Deferred.make<void>();
		let signal: AbortSignal | null | undefined;
		fixture.fetchFn.mockImplementationOnce((_input, init) => {
			signal = init?.signal;
			Effect.runSync(Deferred.succeed(started, undefined));
			return new Promise<Response>(() => undefined);
		});
		const retry = yield* Effect.promise(() => fixture.requestFn());
		const fiber = yield* fixture.mail.handleWebhookFx(retry).pipe(Effect.forkChild);
		yield* Deferred.await(started);
		yield* TestClock.adjust(3_999);
		expect(signal?.aborted).toBe(false);
		yield* TestClock.adjust(1);
		expect((yield* Fiber.join(fiber)).status).toBe(503);
		expect(signal?.aborted).toBe(true);
	}),
);
