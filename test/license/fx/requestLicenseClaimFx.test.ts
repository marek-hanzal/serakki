import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { requestLicenseClaimFx } from "~/license/fx/requestLicenseClaimFx";

const rpc = vi.hoisted(() => ({
	claimFn: vi.fn<(input: unknown) => Promise<unknown>>(),
}));
vi.mock("~/license/serverfn/LicenseServerFns", () => ({
	licenseClaimFn: rpc.claimFn,
}));

it("uses the admitted fetch capability and rejects a claim acknowledgement for another licence", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	rpc.claimFn.mockResolvedValueOnce({
		license: "serakki-mini",
		status: "added",
	});
	expect(
		await Effect.runPromise(
			requestLicenseClaimFx({
				license: "serakki-mini",
				fetchFn,
			}),
		),
	).toEqual({
		license: "serakki-mini",
		status: "added",
	});
	expect(rpc.claimFn).toHaveBeenCalledWith({
		data: {
			license: "serakki-mini",
		},
		fetch: fetchFn,
		signal: expect.any(AbortSignal),
	});
	rpc.claimFn.mockResolvedValueOnce({
		license: "studio",
		status: "added",
	});
	await expect(
		Effect.runPromise(
			requestLicenseClaimFx({
				license: "serakki-mini",
				fetchFn,
			}),
		),
	).rejects.toMatchObject({
		_tag: "LicenseError",
	});
});
