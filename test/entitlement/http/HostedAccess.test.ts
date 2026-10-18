import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createFixtureFx } from "~test/stripe/fx/syncStripeEntitlementsFx.test/fixture";
import { createFixtureFn, packFn } from "~test/pack-catalog/fx/readPackCatalogFx.test/fixture";
import {
	createCloudFixtureFn,
	appOrigin,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Hosted entitlement admission", () => {
	it("separates runtime/content/Studio grants, rejects before storage, and rechecks live SQL on renewal without Stripe", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, connectionString } = yield* createFixtureFx;
					const storage = yield* Effect.acquireRelease(
						Effect.promise(createFixtureFn),
						(value) => Effect.promise(value.closeFn),
					);
					const premium = yield* Effect.acquireRelease(
						Effect.promise(createFixtureFn),
						(value) => Effect.promise(value.closeFn),
					);
					const requestsFn = () => [
						...storage.requests,
						...premium.requests,
					];

					storage.files.set(
						"catalog.json",
						JSON.stringify({
							serakki: SerakkiAppVersion,
							channel: "public",
						}),
					);
					storage.files.set(
						"serakki-mini/pack.json",
						JSON.stringify(packFn("serakki-mini")),
					);
					premium.files.set("serakki/pack.json", JSON.stringify(packFn("serakki")));
					const owner = yield* Effect.promise(() =>
						database
							.selectFrom("stripe")
							.selectAll()
							.where("customer", "=", "cus_owner")
							.executeTakeFirstOrThrow(),
					);
					const other = yield* Effect.promise(() =>
						database
							.selectFrom("stripe")
							.selectAll()
							.where("customer", "=", "cus_other")
							.executeTakeFirstOrThrow(),
					);
					yield* Effect.promise(() =>
						database
							.insertInto("product")
							.values([
								{
									...owner,
									id: "prod_owner",
									code: "owner",
								},
								{
									...owner,
									id: "prod_second",
									code: "second",
								},
								{
									...other,
									id: "prod_other",
									code: "other",
								},
							])
							.execute(),
					);
					const grantFn = async (
						feature: string,
						binding = owner,
						product = "prod_owner",
					) =>
						database
							.insertInto("entitlement")
							.values({
								...binding,
								product,
								feature,
							})
							.execute();
					const revokeFn = async (feature: string) =>
						database
							.deleteFrom("entitlement")
							.where("user", "=", owner.user)
							.where("feature", "=", feature)
							.execute();
					yield* Effect.promise(() => grantFn("studio", other, "prod_other"));
					vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", "https://public.example.test");
					vi.stubEnv("SERAKKI_PREMIUM_ORIGIN", "https://premium.example.test");
					vi.stubEnv("SERAKKI_PREMIUM_KEY", "fixture-key");
					vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://my.example.test");
					vi.stubEnv("SERAKKI_USER_DATA_KEY", "fixture-key");
					vi.stubEnv(
						"SERAKKI_USER_DATA_STORAGE",
						JSON.stringify({
							endpoint: "https://storage.example.test",
							region: "de",
							bucket: "bucket",
							accessKeyId: "fixture",
							secretAccessKey: "fixture",
						}),
					);
					const fixture = yield* Effect.promise(() =>
						createCloudFixtureFn({
							connectionString,
							user: owner.user,
							catalog: [
								"public",
								"premium",
							].map((channel) => ({
								url: `https://${channel}.example.test`,
								endpoint:
									channel === "premium" ? premium.endpoint : storage.endpoint,
								region: "de",
								bucket: "bucket",
								key: "fixture",
							})),
						}),
					);
					yield* Effect.addFinalizer(() =>
						Effect.promise(() => fixture.runtime.dispose()),
					);
					const { requireStudioFn } = yield* Effect.promise(
						() => import("~/entitlement/serverfn/EntitlementServerFns"),
					);
					const { CloudBackend } = yield* Effect.promise(
						() => import("~/application-backend/service/CloudBackend"),
					);
					const cloud = yield* Effect.promise(() =>
						fixture.runtime.runPromise(CloudBackend),
					);
					yield* Effect.promise(() => import("~/_route"));
					const { Route: files } = yield* Effect.promise(
						() => import("~/@routes/api/my/files"),
					);
					const { Route: cdn } = yield* Effect.promise(
						() => import("~/@routes/api/my/storage"),
					);
					const stripeFetchFn = vi.fn(() => {
						throw new Error("Entitlement admission must never fetch Stripe.");
					});
					vi.stubGlobal("fetch", stripeFetchFn);
					const gameFn = (id: string) =>
						fixture.invokeFn(fixture.game.gamesReadFn, {
							packageId: id,
						});
					const renewFn = () =>
						fixture.invokeFn(fixture.game.gamesRenewResourcesFn, {
							filename: "https://premium.example.test/serakki/pack.json",
						});
					const studioFn = () =>
						fixture.invokeFn(requireStudioFn, undefined, fixture.requestFn("GET"));
					const cdnFn = () =>
						invokeServerRouteTestFn(
							cdn,
							new Request(`${appOrigin}/api/my/storage`, {
								headers: fixture.requestFn("GET").headers,
							}),
						);
					const filesFn = (data: unknown) =>
						invokeServerRouteTestFn(
							files,
							new Request(`${appOrigin}/api/my/files`, {
								method: "POST",
								headers: fixture.requestFn().headers,
								body: JSON.stringify(data),
							}),
						);
					yield* Effect.promise(async () => {
						for (const operationFn of [
							() => gameFn("serakki-mini"),
							() => gameFn("serakki"),
							renewFn,
							studioFn,
							cdnFn,
						])
							expect((await operationFn()).status).toBe(403);
						expect(requestsFn()).toEqual([]);
						await grantFn("mini");
						expect((await gameFn("serakki-mini")).status).toBe(403);
						await grantFn("serapack-mini");
						expect((await gameFn("serakki-mini")).status).toBe(200);
						const reads = requestsFn().length;
						expect((await gameFn("serakki")).status).toBe(403);
						expect((await renewFn()).status).toBe(403);
						expect(requestsFn()).toHaveLength(reads);
						const save = {
							action: "write",
							path: "game/saves/serakki-mini/current.serasave",
						};
						const saveResponse = await filesFn(save);
						expect(saveResponse.status).toBe(200);
						expect(
							new URL((await saveResponse.json()).url).searchParams.get(
								"X-Amz-Expires",
							),
						).toBe("3600");
						expect(
							(
								await filesFn([
									{
										action: "read",
										path: "game/preferences.json",
									},
									{
										action: "list",
										path: "editor/projects/",
									},
								])
							).status,
						).toBe(403);
						expect(
							(
								await filesFn({
									action: "list",
									path: "game/saves/serakki-mini",
								})
							).status,
						).toBe(403);
						await grantFn("desktop-serakki");
						await grantFn("serapack-serakki");
						expect((await gameFn("serakki")).status).toBe(403);
						await grantFn("serakki");
						const full = await gameFn("serakki");
						expect(full.status).toBe(200);
						const token = await renewFn();
						expect(token.status).toBe(200);
						expect(
							(await token.json()).expiresAt - Math.floor(Date.now() / 1000),
						).toBeGreaterThanOrEqual(3598);
						expect((await studioFn()).status).toBe(403);
						await grantFn("studio");
						await grantFn("studio", owner, "prod_second");
						await database
							.deleteFrom("entitlement")
							.where("user", "=", owner.user)
							.where("product", "=", "prod_owner")
							.where("feature", "=", "studio")
							.execute();
						expect((await studioFn()).status).toBe(200);
						expect(
							(
								await filesFn({
									action: "list",
									path: "editor/projects/",
								})
							).status,
						).toBe(200);
						const media = await cdnFn();
						expect(media.status).toBe(200);
						expect((await media.json()).prefix).toBe(`/${owner.user}/editor/`);
						await revokeFn("studio");
						for (const operationFn of [
							studioFn,
							cdnFn,
							() =>
								filesFn({
									action: "read",
									path: "editor/projects/a/project.json",
								}),
						])
							expect((await operationFn()).status).toBe(403);
						await revokeFn("serapack-serakki");
						const priorReads = requestsFn().length;
						expect((await renewFn()).status).toBe(403);
						expect((await gameFn("serakki")).status).toBe(403);
						expect(requestsFn()).toHaveLength(priorReads);
						vi.spyOn(cloud, "readEntitlementsFx").mockReturnValue(
							Effect.fail(new Error("SQL unavailable")),
						);
						expect((await cdnFn()).status).toBe(503);
						expect(stripeFetchFn).not.toHaveBeenCalled();
					});
				}),
			),
		);
	});
});
