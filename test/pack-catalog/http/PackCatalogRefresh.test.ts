import "~test/application-backend/serverfn/mockStartServerFunctions";
import { randomUUID } from "node:crypto";
import { Effect, type Scope } from "effect";
import { expect, it, vi } from "vitest";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

const storage = [
	{
		url: "https://community.example.test",
		endpoint: "https://storage.example.test",
		region: "de",
		bucket: "community",
		key: "private-write-password",
	},
];
const urls = [
	"https://community.example.test/catalog/games.json",
];

const prepareFn = async () => {
	const state: {
		roles: string[];
		roleFailure: boolean;
		refreshFx: Effect.Effect<readonly string[], unknown, Scope.Scope>;
	} = {
		roles: [
			"user",
		],
		roleFailure: false,
		refreshFx: Effect.succeed(urls),
	};
	const refreshFn = vi.fn((_storage: unknown) => state.refreshFx);
	vi.doMock("~/pack-catalog/fx/refreshStoragePackCatalogFx", () => ({
		refreshStoragePackCatalogFx: refreshFn,
	}));
	vi.stubEnv("SERAKKI_CATALOG_PUBLICATION_STORAGE", JSON.stringify(storage));
	const fixture = await createCloudFixtureFn({
		connectionString: "postgres://unused:unused@localhost/unused",
		mockUserAdmission: true,
		sessionCookies: [
			"renewed=session; Path=/; HttpOnly; Secure",
		],
	});
	await import("~/_route");
	const { Route } = await import("~/@routes/api/catalog/refresh");
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const queryFn = vi
		.spyOn(cloud.database.getExecutor(), "executeQuery")
		.mockImplementation(async () => {
			if (state.roleFailure) throw new Error("private database failure");
			return {
				rows: state.roles.map((role) => ({
					role: JSON.stringify(role),
				})),
			};
		});
	const requestFn = (method = "POST", origin = appOrigin, signal?: AbortSignal) =>
		new Request(`${appOrigin}/api/catalog/refresh?user=attacker&source=https://attacker.test`, {
			method,
			headers: fixture.requestFn(method, origin).headers,
			signal,
			...(method === "POST"
				? {
						body: JSON.stringify({
							storage: "attacker",
							role: "root",
						}),
					}
				: {}),
		});
	return {
		...fixture,
		publication: state,
		refreshFn,
		queryFn,
		requestFn,
		invokeFn: (request = requestFn()) => invokeServerRouteTestFn(Route, request),
	};
};

it("admits only the live Root account before publishing configured sources and fails closed after revocation", async () => {
	const fixture = await prepareFn();
	fixture.state.mode = "none";
	expect((await fixture.invokeFn()).status).toBe(401);
	fixture.state.mode = "valid";
	expect(
		(await fixture.invokeFn(fixture.requestFn("POST", "https://attacker.test"))).status,
	).toBe(403);
	expect((await fixture.invokeFn(fixture.requestFn("GET"))).status).toBe(405);
	expect((await fixture.invokeFn(fixture.requestFn("HEAD"))).status).toBe(405);
	expect(fixture.queryFn).not.toHaveBeenCalled();
	expect((await fixture.invokeFn()).status).toBe(403);
	expect(fixture.refreshFn).not.toHaveBeenCalled();
	fixture.publication.roles = [
		"root",
	];
	const response = await fixture.invokeFn();
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		urls,
	});
	expect(response.headers.get("cache-control")).toContain("no-store");
	expect(response.headers.getSetCookie()).toContain("renewed=session; Path=/; HttpOnly; Secure");
	expect(fixture.refreshFn).toHaveBeenCalledExactlyOnceWith(storage);
	const roleQuery = fixture.queryFn.mock.calls.at(-1)?.[0];
	expect(roleQuery?.parameters).toEqual([
		fixture.user,
	]);
	fixture.publication.roles = [
		"user",
	];
	expect((await fixture.invokeFn()).status).toBe(403);
	fixture.state.user = randomUUID();
	fixture.publication.roleFailure = true;
	const unavailable = await fixture.invokeFn();
	expect(unavailable.status).toBe(503);
	expect(await unavailable.text()).not.toContain("private database");
	expect(fixture.queryFn.mock.calls.at(-1)?.[0].parameters).toEqual([
		fixture.state.user,
	]);
	expect(fixture.refreshFn).toHaveBeenCalledTimes(1);
	fixture.publication.roleFailure = false;
	fixture.publication.roles = [
		"root",
	];
	fixture.publication.refreshFx = Effect.fail(new Error("private storage credentials"));
	const failed = await fixture.invokeFn();
	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain("private storage credentials");
	expect(fixture.refreshFn).toHaveBeenCalledTimes(2);
});

it("cancels an in-flight publication and releases its request scope on disconnect", async () => {
	const fixture = await prepareFn();
	fixture.publication.roles = [
		"root",
	];
	let closed = false;
	let startedFn = () => {};
	const started = new Promise<void>((resolveFn) => {
		startedFn = resolveFn;
	});
	fixture.publication.refreshFx = Effect.gen(function* () {
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				closed = true;
			}),
		);
		yield* Effect.sync(startedFn);
		return yield* Effect.never;
	});
	const controller = new AbortController();
	const pending = fixture.invokeFn(fixture.requestFn("POST", appOrigin, controller.signal));
	await started;
	controller.abort();
	await pending;
	expect(closed).toBe(true);
	expect(fixture.refreshFn).toHaveBeenCalledTimes(1);
});
