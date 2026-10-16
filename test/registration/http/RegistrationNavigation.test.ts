import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	sessionCookie,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

it("fixes all registration destinations server-side and preserves signed acceptance without inventing an OAuth challenge", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn({
		registrationRegistered: false,
	});
	const sent = await fixture.invokeFn(fixture.registration.registrationRequestFn, {
		email: "player@example.test",
		terms: true,
	});
	expect(sent.status).toBe(200);
	expect(await fixture.authRequestFn.mock.calls[0]?.[1].json()).toEqual({
		email: "player@example.test",
		callbackURL: `${appOrigin}/api/registration/callback`,
		newUserCallbackURL: `${appOrigin}/api/registration/callback`,
		errorCallbackURL: `${appOrigin}/api/registration/callback`,
	});
	const cookies = sent.headers.getSetCookie();
	expect(cookies).toHaveLength(1);
	expect(cookies[0]).toContain("__Secure-serakki.registration=");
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
	).toBe(`${appOrigin}/register/finish`);
	expect(connectFn).not.toHaveBeenCalled();
});

it("rejects unchecked Terms and caller-supplied identity, roles or destinations before sending any email", async () => {
	const fixture = await createCloudFixtureFn();
	for (const body of [
		{
			email: "player@example.test",
			terms: false,
		},
		{
			email: "player@example.test",
			terms: true,
			role: "root",
		},
		{
			email: "player@example.test",
			terms: true,
			user: "other",
		},
		{
			email: "player@example.test",
			terms: true,
			callbackURL: "https://foreign.test/",
		},
	])
		expect(
			(await fixture.invokeFn(fixture.registration.registrationRequestFn, body)).status,
		).toBe(400);
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});

it("rejects callback sessions without a current verified identity even when Auth responds successfully", async () => {
	const fixture = await createCloudFixtureFn();
	for (const mode of [
		"none",
		"expired",
		"unverified",
		"mismatch",
		"unavailable",
	] as const) {
		fixture.state.mode = mode;
		const response = await fixture.registrationCallbackFn(
			new Request(`${appOrigin}/api/registration/callback`),
		);
		expect(response.headers.get("location")).toBe(`${appOrigin}/register/link-expired`);
		expect(response.headers.getSetCookie()).toEqual([]);
	}
});

it("reports unconfigured Auth after rejecting foreign-origin account requests", async () => {
	const fixture = await createCloudFixtureFn({
		authConfigured: false,
	});
	const input = {
		email: "player@example.test",
		terms: true,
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
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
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
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});

it("preserves session refresh cookies when a signed-in caller has no valid acceptance receipt", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		sessionCookies: [
			`${sessionCookie}; Path=/; HttpOnly; Secure`,
		],
	});
	const response = await fixture.invokeFn(fixture.registration.registrationCompleteFn);
	expect(response.status).toBe(401);
	expect(response.headers.getSetCookie()).toEqual(
		expect.arrayContaining([
			expect.stringContaining(sessionCookie),
		]),
	);
	expect(connectFn).not.toHaveBeenCalled();
});

it("carries an admitted catalog destination through the Auth link and completion document", async () => {
	const fixture = await createCloudFixtureFn({
		registrationRegistered: false,
	});
	const destination = `${appOrigin}/my/dashboard/catalog`;
	await fixture.invokeFn(fixture.registration.registrationRequestFn, {
		email: "player@example.test",
		terms: true,
		return: destination,
	});
	const body = await fixture.authRequestFn.mock.calls[0]?.[1].json();
	expect(new URL(body.callbackURL).searchParams.get("return")).toBe(destination);
	const response = await fixture.registrationCallbackFn(
		new Request(body.callbackURL, {
			headers: {
				Cookie: sessionCookie,
			},
		}),
	);
	const next = new URL(response.headers.get("location") ?? "");
	expect(next.pathname).toBe("/register/finish");
	expect(next.searchParams.get("return")).toBe(destination);
});
