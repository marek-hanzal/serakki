import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";

it("returns the admitted account's current projection only after reconciliation in the same request", async () => {
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
	});
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const { syncEntitlementsFn } = await import("~/entitlement/serverfn/syncEntitlementsFn");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const rows = [
		{
			product: "prod_owned",
			code: "serakki",
			feature: "studio",
		},
	];
	const order: string[] = [];
	const syncFn = vi.spyOn(cloud, "syncEntitlementsFx").mockImplementation(() =>
		Effect.sync(() => {
			order.push("sync");
		}),
	);
	const readFn = vi.spyOn(cloud, "readEntitlementsFx").mockImplementation(() =>
		Effect.sync(() => {
			order.push("read");
			return rows;
		}),
	);
	const response = await fixture.invokeFn(syncEntitlementsFn, {
		user: randomUUID(),
		customer: "cus_foreign",
	});
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(await response.json()).toEqual(rows);
	expect(order).toEqual([
		"sync",
		"read",
	]);
	expect(syncFn).toHaveBeenCalledExactlyOnceWith(fixture.user);
	expect(readFn).toHaveBeenCalledExactlyOnceWith(fixture.user);
	readFn.mockReturnValueOnce(Effect.fail(new Error("private projection read failure")));
	const failed = await fixture.invokeFn(syncEntitlementsFn);
	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain("private");
	expect(syncFn).toHaveBeenCalledTimes(2);
	expect(readFn).toHaveBeenCalledTimes(2);
});
