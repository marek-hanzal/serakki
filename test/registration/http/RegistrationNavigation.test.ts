import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	sessionCookie,
	challengeCookie,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

it("fixes all registration destinations server-side and preserves independent challenge and signed-acceptance cookies without a database", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn();
	const sent = await fixture.invokeFn(fixture.registration.registrationRequestFn, {
		email: "player@example.test",
		terms: true,
		version: "2026-10-15",
	});
	expect(sent.status).toBe(200);
	expect(JSON.parse(String(fixture.upstreamFn.mock.calls[0]?.[1]?.body))).toEqual({
		email: "player@example.test",
		callbackURL: `${appOrigin}/api/registration/callback`,
		newUserCallbackURL: `${appOrigin}/api/registration/callback`,
		errorCallbackURL: `${appOrigin}/register?error=link`,
	});
	const cookies = sent.headers.getSetCookie();
	expect(cookies).toHaveLength(2);
	expect(cookies[0]).toContain(challengeCookie);
	expect(cookies[1]).toContain("__Secure-serakki.registration=");
	for (const cookie of cookies) {
		expect(cookie).toContain("SameSite=Lax");
		expect(cookie).toContain("HttpOnly");
		expect(cookie).not.toContain("Domain=");
		expect(cookie).not.toContain("Partitioned");
	}
	expect(
		(
			await fixture.registrationCallbackFn(
				new Request(`${appOrigin}/api/registration/callback`, {
					headers: {
						Cookie: sessionCookie,
					},
				}),
			)
		).headers.get("location"),
	).toBe(`${appOrigin}/register?complete=1`);
	expect(connectFn).not.toHaveBeenCalled();
});

it("rejects unchecked Terms and caller-supplied identity, roles or destinations before sending any email", async () => {
	const fixture = await createCloudFixtureFn();
	for (const body of [
		{
			email: "player@example.test",
			terms: false,
			version: "2026-10-15",
		},
		{
			email: "player@example.test",
			terms: true,
			version: "2026-10-15",
			role: "root",
		},
		{
			email: "player@example.test",
			terms: true,
			version: "2026-10-15",
			user: "other",
		},
		{
			email: "player@example.test",
			terms: true,
			version: "2026-10-15",
			callbackURL: "https://foreign.test/",
		},
	])
		expect(
			(await fixture.invokeFn(fixture.registration.registrationRequestFn, body)).status,
		).toBe(400);
	expect(fixture.upstreamFn).not.toHaveBeenCalled();
});

it("exchanges the Managed Auth verifier on the protocol route and rejects an invalid verifier despite another signed-in session", async () => {
	const fixture = await createCloudFixtureFn();
	const exchange = await fixture.registrationCallbackFn(
		new Request(
			`${appOrigin}/api/registration/callback?neon_auth_session_verifier=valid-verifier`,
			{
				headers: {
					Cookie: challengeCookie,
				},
			},
		),
	);
	expect(exchange.status).toBe(302);
	expect(exchange.headers.get("location")).toBe(`${appOrigin}/api/registration/callback`);
	expect(exchange.headers.getSetCookie()).toEqual([
		expect.stringContaining(sessionCookie),
		expect.any(String),
	]);
	expect(exchange.headers.getSetCookie().join(";")).not.toContain("Partitioned");
	const callbackRequest = fixture.upstreamFn.mock.calls[0]?.[0];
	expect(
		new URL(
			callbackRequest instanceof Request ? callbackRequest.url : String(callbackRequest),
		).searchParams.get("neon_auth_session_verifier"),
	).toBe("valid-verifier");
	const invalid = await fixture.registrationCallbackFn(
		new Request(`${appOrigin}/api/registration/callback?neon_auth_session_verifier=invalid`, {
			headers: {
				Cookie: sessionCookie,
			},
		}),
	);
	expect(invalid.headers.get("location")).toBe(`${appOrigin}/register?error=link`);
});

it("reports unconfigured Auth after rejecting foreign-origin account requests", async () => {
	const fixture = await createCloudFixtureFn({
		authConfigured: false,
	});
	const input = {
		email: "player@example.test",
		terms: true,
		version: "2026-10-15",
	};
	expect((await fixture.invokeFn(fixture.registration.registrationRequestFn, input)).status).toBe(
		503,
	);
	expect(
		(
			await fixture.invokeFn(
				fixture.registration.registrationRequestFn,
				input,
				fixture.requestFn("POST", "https://foreign.test"),
			)
		).status,
	).toBe(403);
	expect(fixture.upstreamFn).not.toHaveBeenCalled();
});

it("rejects caller identity and role fields at the completion boundary before Auth or SQL", async () => {
	const fixture = await createCloudFixtureFn({
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
	});
	const response = await fixture.invokeFn(fixture.registration.registrationCompleteFn, {
		user: "other",
		role: "root",
	});
	expect(response.status).toBe(400);
	expect(fixture.upstreamFn).not.toHaveBeenCalled();
});

it("preserves managed session refresh cookies when a signed-in caller has no valid acceptance receipt", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn({
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		sessionCookies: [
			`${sessionCookie}; Path=/; HttpOnly; Secure`,
			`${challengeCookie}; Path=/; HttpOnly; Secure`,
		],
	});
	const response = await fixture.invokeFn(fixture.registration.registrationCompleteFn);
	expect(response.status).toBe(401);
	expect(response.headers.getSetCookie()).toEqual(
		expect.arrayContaining([
			expect.stringContaining(sessionCookie),
			expect.stringContaining(challengeCookie),
		]),
	);
	expect(connectFn).not.toHaveBeenCalled();
});
