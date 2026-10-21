import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";

it("binds email choices to the live document account and rejects foreign account input before mutation", async () => {
	const readFx = vi.fn((_input: unknown) =>
		Effect.succeed([
			"free-dlc",
		]),
	);
	const changeFx = vi.fn((_input: unknown) =>
		Effect.succeed([
			"release",
			"free-dlc",
		]),
	);
	vi.doMock("~/mail-subscription/fx/readMailSubscriptionsFx", () => ({
		readMailSubscriptionsFx: readFx,
	}));
	vi.doMock("~/mail-subscription/fx/changeMailSubscriptionFx", () => ({
		changeMailSubscriptionFx: changeFx,
	}));
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
	});
	const { readMailSubscriptionsFn } = await import(
		"~/mail-subscription/serverfn/readMailSubscriptionsFn"
	);
	const { changeMailSubscriptionFn } = await import(
		"~/mail-subscription/serverfn/changeMailSubscriptionFn"
	);
	const read = await fixture.invokeFn(readMailSubscriptionsFn);
	expect(read.status).toBe(200);
	expect(read.headers.get("cache-control")).toBe("no-store");
	expect(await read.json()).toEqual([
		"free-dlc",
	]);
	expect(readFx.mock.calls[0]?.[0]).toMatchObject({
		user: fixture.user,
	});
	const changed = await fixture.invokeFn(changeMailSubscriptionFn, {
		category: "release",
		subscribed: true,
	});
	expect(changed.status).toBe(200);
	expect(changeFx.mock.calls[0]?.[0]).toMatchObject({
		user: fixture.user,
		change: {
			category: "release",
			subscribed: true,
		},
	});
	const foreign = await fixture.invokeFn(changeMailSubscriptionFn, {
		user: "foreign",
		category: "all",
		subscribed: true,
	});
	expect(foreign.status).toBe(400);
	expect(changeFx).toHaveBeenCalledOnce();
	fixture.state.mode = "none";
	expect(
		(
			await fixture.invokeFn(changeMailSubscriptionFn, {
				category: "all",
				subscribed: false,
			})
		).status,
	).toBe(401);
	expect(changeFx).toHaveBeenCalledOnce();
	vi.doUnmock("~/mail-subscription/fx/readMailSubscriptionsFx");
	vi.doUnmock("~/mail-subscription/fx/changeMailSubscriptionFx");
});
