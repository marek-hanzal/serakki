import { createServer } from "node:http";
import { once } from "node:events";
import { Pool } from "pg";
import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { appOrigin, sessionCookie, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

it("keeps public health, registration and managed-session admission database-free before reporting unavailable persistence", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn();
	const { healthFn, invokeFn, registration, auth, game, clients, state, upstreamFn } = fixture;
	expect((await healthFn()).status).toBe(200);
	expect(upstreamFn).not.toHaveBeenCalled();
	expect(connectFn).not.toHaveBeenCalled();
	const sent = await invokeFn(registration.registrationRequestFn, {
		email: "player@example.test",
		terms: true,
		version: "2026-10-15",
	});
	expect(sent.status).toBe(200);
	expect(sent.headers.getSetCookie()).toEqual([
		expect.stringContaining("__Secure-serakki.registration="),
	]);
	expect(
		(
			await invokeFn(registration.registrationRequestFn, {
				email: "player@example.test",
				terms: true,
				version: "2026-10-14",
			})
		).status,
	).toBe(409);
	const callback = await fixture.registrationCallbackFn(
		new Request(`${appOrigin}/api/registration/callback`, {
			headers: {
				Cookie: sessionCookie,
			},
		}),
	);
	expect(callback.headers.get("location")).toBe(`${appOrigin}/register/finish`);
	expect((await invokeFn(game.gamesListFn)).status).toBe(503);
	const { EditorMediaHandler } = await import("~/resource-delivery/server/EditorMediaHandler");
	expect((await EditorMediaHandler(new Request(`${appOrigin}/api/media/editor`))).status).toBe(
		401,
	);
	expect(
		(
			await EditorMediaHandler(
				new Request(
					`${appOrigin}/api/media/editor?${new URLSearchParams({
						projectId: JSON.stringify("missing"),
						resourceUid: JSON.stringify("missing"),
						version: "1",
					})}`,
				),
			)
		).status,
	).toBe(401);
	expect(
		(
			await invokeFn(auth.authLoginFn, {
				email: "player@example.test",
			})
		).status,
	).toBe(503);
	for (const [mode, status] of [
		[
			"none",
			401,
		],
		[
			"expired",
			401,
		],
		[
			"unverified",
			401,
		],
		[
			"mismatch",
			401,
		],
		[
			"unavailable",
			503,
		],
		[
			"valid",
			200,
		],
	] as const) {
		state.mode = mode;
		const response = await invokeFn(clients.clientOpenFn);
		expect(response.status).toBe(status);
	}
	upstreamFn.mockClear();
	expect(
		await (await invokeFn(auth.authSessionFn, undefined, fixture.requestFn("GET"))).json(),
	).toEqual({
		id: fixture.user,
		email: "player@example.test",
	});
	for (const [input] of upstreamFn.mock.calls)
		expect(
			new URL(input instanceof Request ? input.url : input.toString()).searchParams.get(
				"disableCookieCache",
			),
		).toBe("true");
	const logout = await invokeFn(auth.authLogoutFn);
	expect(logout.status).toBe(200);
	expect(logout.headers.getSetCookie()).toEqual([
		expect.stringContaining("Max-Age=0"),
		expect.stringContaining("Max-Age=0"),
	]);
	expect((await invokeFn(clients.clientOpenFn)).status).toBe(401);
	expect(connectFn).not.toHaveBeenCalled();
});

it("authenticates each persistence operation before rejecting its missing database", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn();
	for (const [operation, input] of [
		[
			fixture.game.gamesListFn,
			undefined,
		],
		[
			fixture.saves.savesListFn,
			{
				packageId: "missing",
			},
		],
		[
			fixture.projects.projectListFn,
			undefined,
		],
		[
			fixture.preferences.preferencesAccentReadFn,
			undefined,
		],
	] as const) {
		fixture.state.mode = "none";
		expect((await fixture.invokeFn(operation, input)).status).toBe(401);
		fixture.state.mode = "valid";
		expect((await fixture.invokeFn(operation, input)).status).toBe(503);
	}
	expect(connectFn).not.toHaveBeenCalled();
});

it("requires a live session for S3-only catalog reads after user request admission", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
	});
	const data = {
		url: "https://unknown.example.test",
	};
	fixture.state.mode = "none";
	expect(
		(await fixture.invokeFn(fixture.catalogFns.packCatalogFn, data, fixture.requestFn("GET")))
			.status,
	).toBe(401);
	fixture.state.mode = "valid";
	const response = await fixture.invokeFn(
		fixture.catalogFns.packCatalogFn,
		data,
		fixture.requestFn("GET"),
	);
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		error: "Catalog source is not configured.",
	});
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(connectFn).not.toHaveBeenCalled();
});

it("cancels the actual S3 request when the incoming catalog server-function request aborts", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const started = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const disconnectedFn = vi.fn();
	const requests: string[] = [];
	const server = createServer((request, response) => {
		requests.push(request.url ?? "");
		if (request.url === "/bucket/catalog.json?x-id=GetObject") {
			response.once("close", disconnectedFn);
			Effect.runSync(Deferred.succeed(started, undefined));
			void Effect.runPromise(Deferred.await(release)).then(() =>
				response.end(
					JSON.stringify({
						serakki: SerakkiAppVersion,
						channel: "public",
					}),
				),
			);
			return;
		}
		response.end('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"/>');
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing S3 port.");
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
		catalog: [
			{
				url: "https://public.example.test",
				endpoint: `http://127.0.0.1:${address.port}`,
				region: "de",
				bucket: "bucket",
				key: "fixture-readonly-password",
			},
		],
	});
	const incoming = new AbortController();
	const pending = fixture.invokeFn(
		fixture.catalogFns.packCatalogFn,
		{
			url: "https://public.example.test",
		},
		fixture.requestFn("GET", appOrigin, incoming.signal),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		incoming.abort();
		await vi.waitFor(() => expect(disconnectedFn).toHaveBeenCalledOnce());
		await pending;
		expect(requests).toHaveLength(1);
		expect(connectFn).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await pending;
		server.closeAllConnections();
		await new Promise<void>((resolveFn, rejectFn) =>
			server.close((error) => (error ? rejectFn(error) : resolveFn())),
		);
	}
});

it("rejects foreign, null and missing mutation origins before managed Auth or database admission", async () => {
	const fixture = await createCloudFixtureFn();
	for (const origin of [
		"https://foreign.test",
		"null",
		`${appOrigin}.evil.test`,
		undefined,
	]) {
		const request = new Request(`${appOrigin}/__server-function`, {
			method: "POST",
			headers:
				origin === undefined
					? {}
					: {
							Origin: origin,
						},
		});
		expect(
			(await fixture.invokeFn(fixture.clients.clientOpenFn, undefined, request)).status,
		).toBe(403);
		expect(
			(
				await fixture.invokeFn(
					fixture.registration.registrationRequestFn,
					{
						email: "player@example.test",
						terms: true,
						version: "2026-10-15",
					},
					request,
				)
			).status,
		).toBe(403);
	}
	expect(fixture.upstreamFn).not.toHaveBeenCalled();
});

it("admits licence claims through the exact session and origin before touching persistence", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn();
	const input = {
		license: "serakki-mini",
	};
	expect(
		(
			await fixture.invokeFn(
				fixture.licenses.licenseClaimFn,
				input,
				fixture.requestFn("POST", "https://foreign.test"),
			)
		).status,
	).toBe(403);
	fixture.state.mode = "none";
	expect((await fixture.invokeFn(fixture.licenses.licenseClaimFn, input)).status).toBe(401);
	fixture.state.mode = "valid";
	expect((await fixture.invokeFn(fixture.licenses.licenseClaimFn, input)).status).toBe(503);
	expect(connectFn).not.toHaveBeenCalled();
	expect(
		(
			await fixture.invokeFn(fixture.licenses.licenseClaimFn, {
				...input,
				user: "other-user",
			})
		).status,
	).toBe(503);
});
