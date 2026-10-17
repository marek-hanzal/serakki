// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { expect } from "vitest";
import { it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { createFixtureFn } from "./createWelcomeMailFx.test/fixture";

it("attaches the three canonical legal files byte-for-byte and keeps the same opaque account key on repeated completion", async () => {
	const fixture = await createFixtureFn();
	await Effect.runPromise(fixture.mail.sendFx(fixture.user));
	await Effect.runPromise(fixture.mail.sendFx(fixture.user));
	const first = fixture.readRequestFn(0);
	const second = fixture.readRequestFn(1);
	expect(first.body.to).toEqual([
		fixture.user.email,
	]);
	expect(first.headers.get("idempotency-key")).toMatch(/^welcome\/[a-f0-9]{64}$/);
	expect(second.headers.get("idempotency-key")).toBe(first.headers.get("idempotency-key"));
	expect(second.wire).toBe(first.wire);
	const headers = [
		...first.headers.values(),
	].join(" ");
	expect(headers).not.toContain(fixture.user.id);
	expect(headers).not.toContain(fixture.user.email);
	expect(first.body.attachments.map((attachment) => attachment.filename).sort()).toEqual([
		"EULA.md",
		"PRIVACY.md",
		"TERMS.md",
	]);
	for (const attachment of first.body.attachments) {
		expect(Buffer.from(attachment.content, "base64")).toEqual(
			await readFile(attachment.filename),
		);
	}
	expect(first.body.html).toContain(
		"https://cdn.dev.serakki.test/media/serakki-mail-welcome.png",
	);
	expect(
		new DOMParser()
			.parseFromString(first.body.html, "text/html")
			.querySelector("a")
			?.getAttribute("href"),
	).toBe("https://dev.serakki.test/my/dashboard/catalog");
	expect(first.body.text).toContain("https://dev.serakki.test/my/dashboard/catalog");
	await Effect.runPromise(
		fixture.mail.sendFx({
			...fixture.user,
			id: "different-account",
		}),
	);
	expect(fixture.readRequestFn(2).headers.get("idempotency-key")).not.toBe(
		first.headers.get("idempotency-key"),
	);
});

it("retries a temporary outage and a lost response with the identical complete request", async () => {
	const fixture = await createFixtureFn();
	fixture.fetchFn.mockResolvedValueOnce(
		new Response(null, {
			status: 503,
		}),
	);
	fixture.fetchFn.mockRejectedValueOnce(new TypeError("Lost provider response"));
	await Effect.runPromise(fixture.mail.sendFx(fixture.user));
	expect(fixture.fetchFn).toHaveBeenCalledTimes(3);
	for (const index of [
		1,
		2,
	]) {
		expect(fixture.readRequestFn(index)).toEqual(fixture.readRequestFn(0));
	}
});

it("retries an in-flight idempotent operation but never changes the key to bypass a payload conflict", async () => {
	const fixture = await createFixtureFn();
	fixture.fetchFn.mockResolvedValueOnce(
		Response.json(
			{
				name: "concurrent_idempotent_requests",
			},
			{
				status: 409,
			},
		),
	);
	await Effect.runPromise(fixture.mail.sendFx(fixture.user));
	expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
	expect(fixture.readRequestFn(1)).toEqual(fixture.readRequestFn(0));
	fixture.fetchFn.mockClear();
	fixture.fetchFn.mockResolvedValueOnce(
		Response.json(
			{
				name: "invalid_idempotent_request",
			},
			{
				status: 409,
			},
		),
	);
	expect(
		await Effect.runPromise(fixture.mail.sendFx(fixture.user).pipe(Effect.result)),
	).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
});

it("does not retry permanent sender failures or expose provider error details", async () => {
	const fixture = await createFixtureFn();
	fixture.fetchFn.mockResolvedValueOnce(
		Response.json(
			{
				message: `Invalid sender for ${fixture.user.email}`,
			},
			{
				status: 401,
			},
		),
	);
	const result = await Effect.runPromise(fixture.mail.sendFx(fixture.user).pipe(Effect.result));
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(JSON.stringify(result)).not.toContain(fixture.user.email);
	expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
});

it.effect(
	"aborts each stalled attempt, stops after two retries and stays inside the four-second budget",
	() =>
		Effect.gen(function* () {
			const fixture = yield* Effect.promise(createFixtureFn);
			const started = yield* Deferred.make<void>();
			const signals: (AbortSignal | null | undefined)[] = [];
			fixture.fetchFn.mockImplementation((_input, init) => {
				signals.push(init?.signal);
				Effect.runSync(Deferred.succeed(started, undefined));
				return new Promise<Response>(() => undefined);
			});
			const fiber = yield* fixture.mail
				.sendFx(fixture.user)
				.pipe(Effect.result, Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(999);
			expect(signals[0]?.aborted).toBe(false);
			yield* TestClock.adjust(1);
			expect(signals[0]?.aborted).toBe(true);
			yield* TestClock.adjust(250);
			expect(signals).toHaveLength(2);
			yield* TestClock.adjust(1_000);
			expect(signals[1]?.aborted).toBe(true);
			yield* TestClock.adjust(500);
			expect(signals).toHaveLength(3);
			yield* TestClock.adjust(1_000);
			expect(yield* Fiber.join(fiber)).toMatchObject({
				_tag: "Failure",
				failure: {
					reason: "unavailable",
				},
			});
			expect(signals.every((signal) => signal?.aborted)).toBe(true);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(3);
		}),
);
