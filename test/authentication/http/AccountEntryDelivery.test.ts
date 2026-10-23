import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { fetchServerFunctionTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import { appOrigin, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

it("distinguishes unknown login accounts from delivery failures through the declared Start RPC without sending mail", async () => {
	const fixture = await createCloudFixtureFn({
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		registrationRegistered: true,
	});
	const { requestBrowserLoginFx } = await import("~/authentication/fx/requestBrowserLoginFx");
	const responses: Response[] = [];
	const fetchFn: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		const response = await fetchServerFunctionTestFn(
			new Request(request, {
				headers: {
					...Object.fromEntries(request.headers),
					Origin: appOrigin,
				},
			}),
			fixture.serverHost,
		);
		responses.push(response.clone());
		return response;
	};
	fixture.state.sendStatus = 503;
	fixture.state.sendCookies = [
		"delivery=rejected; Path=/; HttpOnly; Secure",
	];
	const result = await Effect.runPromise(
		requestBrowserLoginFx({
			fetchFn,
			input: {
				email: "player@example.test",
				return: "/my/serapacks",
			},
		}).pipe(Effect.result),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "HostedAuthError",
			reason: "unavailable",
		},
	});
	expect(responses.at(-1)?.status).toBe(503);
	expect(responses.at(-1)?.headers.getSetCookie()).toEqual([]);
	expect(fixture.authRequestFn).toHaveBeenCalledTimes(1);
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [
			{
				found: false,
			},
		],
	});
	const unknown = await Effect.runPromise(
		requestBrowserLoginFx({
			fetchFn,
			input: {
				email: "unknown@example.test",
			},
		}).pipe(Effect.result),
	);
	expect(unknown).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "UnknownAccountError",
		},
	});
	expect(fixture.authRequestFn).toHaveBeenCalledTimes(1);
	expect(responses.at(-1)?.status).toBe(404);
	expect(responses.at(-1)?.headers.getSetCookie()).toEqual([]);
});

it("rejects completed registration through the browser RPC before dispatching another code", async () => {
	const fixture = await createCloudFixtureFn({
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		registrationRegistered: true,
	});
	const { requestBrowserRegistrationFx } = await import(
		"~/registration/fx/requestBrowserRegistrationFx"
	);
	const fetchFn: typeof fetch = (input, init) => {
		const request = new Request(input, init);
		return fetchServerFunctionTestFn(
			new Request(request, {
				headers: {
					...Object.fromEntries(request.headers),
					Origin: appOrigin,
				},
			}),
			fixture.serverHost,
		);
	};
	const requestFx = () =>
		requestBrowserRegistrationFx({
			fetchFn,
			input: {
				email: "player@example.test",
				terms: true,
				adult: true,
			},
		}).pipe(Effect.result);
	expect(await Effect.runPromise(requestFx())).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "exists",
		},
	});
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [
			{
				found: false,
				verified: false,
				count: 250,
			},
		],
	});
	expect(await Effect.runPromise(requestFx())).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "overcrowded",
		},
	});
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});
