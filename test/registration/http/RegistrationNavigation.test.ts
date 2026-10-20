import { expect, it } from "vitest";
import {
	sessionCookie,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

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

it("rejects completion without a current verified identity before unavailable persistence", async () => {
	const fixture = await createCloudFixtureFn();
	for (const mode of [
		"none",
		"expired",
		"unverified",
		"mismatch",
		"unavailable",
	] as const) {
		fixture.state.mode = mode;
		const response = await fixture.invokeFn(fixture.registration.registrationCompleteFn);
		expect(response.status).toBe(mode === "unavailable" ? 503 : 401);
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

it("preserves session refresh cookies when account settlement fails", async () => {
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		sessionCookies: [
			`${sessionCookie}; Path=/; HttpOnly; Secure`,
		],
	});
	const response = await fixture.invokeFn(fixture.registration.registrationCompleteFn);
	expect(response.status).toBe(503);
	expect(response.headers.getSetCookie()).toEqual(
		expect.arrayContaining([
			expect.stringContaining(sessionCookie),
		]),
	);
});
