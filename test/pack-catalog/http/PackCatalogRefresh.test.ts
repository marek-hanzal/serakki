import "~test/application-backend/serverfn/mockStartServerFunctions";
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
		spent: boolean;
		budgetFailure: boolean;
		refreshFx: Effect.Effect<readonly string[], unknown, Scope.Scope>;
	} = {
		spent: false,
		budgetFailure: false,
		refreshFx: Effect.succeed(urls),
	};
	const refreshFn = vi.fn((_storage: unknown) => state.refreshFx);
	vi.doMock("~/pack-catalog/fx/refreshStoragePackCatalogFx", () => ({
		refreshStoragePackCatalogFx: refreshFn,
	}));
	vi.stubEnv("SERAKKI_CATALOG_PUBLICATION_STORAGE", JSON.stringify(storage));
	const fixture = await createCloudFixtureFn({
		connectionString: "postgres://unused:unused@localhost/unused",
		authConfigured: false,
	});
	await import("~/_route");
	const { Route } = await import("~/@routes/api/catalog/refresh");
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const queryFn = vi
		.spyOn(cloud.database.getExecutor(), "executeQuery")
		.mockImplementation(async () => {
			if (state.budgetFailure) throw new Error("private database failure");
			const admitted = !state.spent;
			state.spent = true;
			return {
				rows: admitted
					? [
							{
								count: 1,
							},
						]
					: [],
			};
		});
	const requestFn = (method = "POST", signal?: AbortSignal) =>
		new Request(`${appOrigin}/api/catalog/refresh?user=attacker&source=https://attacker.test`, {
			method,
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

it("admits anonymous publication once and rejects repeated requests before Bunny without trusting request configuration", async () => {
	const fixture = await prepareFn();
	expect((await fixture.invokeFn(fixture.requestFn("GET"))).status).toBe(405);
	expect((await fixture.invokeFn(fixture.requestFn("HEAD"))).status).toBe(405);
	expect(fixture.queryFn).not.toHaveBeenCalled();
	const responses = await Promise.all(
		Array.from(
			{
				length: 3,
			},
			() => fixture.invokeFn(),
		),
	);
	expect(responses.map((response) => response.status).sort()).toEqual([
		200,
		429,
		429,
	]);
	const response = responses.find((response) => response.status === 200);
	expect(await response?.json()).toEqual({
		urls,
	});
	for (const response of responses) {
		expect(response.headers.get("cache-control")).toContain("no-store");
		expect(response.headers.getSetCookie()).toEqual([]);
		if (response.status === 429) expect(response.headers.get("retry-after")).toBe("300");
	}
	expect(fixture.sessionFn).not.toHaveBeenCalled();
	expect(fixture.refreshFn).toHaveBeenCalledExactlyOnceWith(storage);
	fixture.publication.spent = false;
	fixture.publication.budgetFailure = true;
	const unavailable = await fixture.invokeFn();
	expect(unavailable.status).toBe(503);
	expect(await unavailable.text()).not.toContain("private database");
	expect(fixture.refreshFn).toHaveBeenCalledTimes(1);
	fixture.publication.budgetFailure = false;
	fixture.publication.refreshFx = Effect.fail(new Error("private storage credentials"));
	const failed = await fixture.invokeFn();
	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain("private storage credentials");
	expect((await fixture.invokeFn()).status).toBe(429);
	expect(fixture.refreshFn).toHaveBeenCalledTimes(2);
});

it("cancels an in-flight publication without refunding the consumed window", async () => {
	const fixture = await prepareFn();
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
	const pending = fixture.invokeFn(fixture.requestFn("POST", controller.signal));
	await started;
	controller.abort();
	await pending;
	expect(closed).toBe(true);
	expect((await fixture.invokeFn()).status).toBe(429);
	expect(fixture.refreshFn).toHaveBeenCalledTimes(1);
});
