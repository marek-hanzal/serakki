import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";

it("binds purchase notifications and acknowledgments to the live document account and exact copy", async () => {
	const fixture = await createCloudFixtureFn({
		user: "owner",
		mockUserAdmission: true,
	});
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const { PurchaseContractNoticeError } = await import(
		"~/purchase-contract/error/PurchaseContractNoticeError"
	);
	const { readPendingPurchaseContractsFn } = await import(
		"~/purchase-contract/serverfn/readPendingPurchaseContractsFn"
	);
	const { acknowledgePurchaseContractFn } = await import(
		"~/purchase-contract/serverfn/acknowledgePurchaseContractFn"
	);
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const notice = {
		id: "cs_owned",
		license: "serakki",
		name: "Serakki",
		at: "2026-10-23T00:00:00.000Z",
		sha256: "a".repeat(64),
	};
	const pendingFx = vi.spyOn(cloud.contracts, "pendingFx").mockReturnValue(
		Effect.succeed([
			notice,
		]),
	);
	const acknowledgeFx = vi.spyOn(cloud.contracts, "acknowledgeFx").mockReturnValue(Effect.void);
	const read = await fixture.invokeFn(
		readPendingPurchaseContractsFn,
		undefined,
		fixture.requestFn("GET"),
	);
	expect(read.status).toBe(200);
	expect(await read.json()).toEqual([
		notice,
	]);
	expect(pendingFx).toHaveBeenCalledExactlyOnceWith(fixture.user);
	const input = {
		id: notice.id,
		sha256: notice.sha256,
	};
	expect((await fixture.invokeFn(acknowledgePurchaseContractFn, input)).status).toBe(200);
	expect(acknowledgeFx).toHaveBeenCalledExactlyOnceWith(fixture.user, input);
	expect(
		(
			await fixture.invokeFn(acknowledgePurchaseContractFn, {
				...input,
				user: "foreign",
			})
		).status,
	).toBe(400);
	expect(acknowledgeFx).toHaveBeenCalledOnce();
	acknowledgeFx.mockReturnValueOnce(
		Effect.fail(
			new PurchaseContractNoticeError({
				reason: "document",
			}),
		),
	);
	expect(
		(
			await fixture.invokeFn(acknowledgePurchaseContractFn, {
				...input,
				id: "cs_foreign",
			})
		).status,
	).toBe(409);
	const originalDocument = fixture.requestFn();
	fixture.state.user = "changed-account";
	expect(
		(await fixture.invokeFn(acknowledgePurchaseContractFn, input, originalDocument)).status,
	).toBe(409);
	expect(acknowledgeFx).toHaveBeenCalledTimes(2);
});
