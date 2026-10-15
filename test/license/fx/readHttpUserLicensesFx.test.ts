import { Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { readHttpUserLicensesFx } from "~/license/fx/readHttpUserLicensesFx";

const apiUrl = "https://api.serakki.test/api/";

it("admits exact grant identities and ISO dates through the authenticated request capability", async () => {
	const license = "pack\0\ud800";
	const fetchFn = vi.fn<typeof fetch>(async () =>
		Response.json([
			{
				license,
				from: "2026-10-15T00:00:00.000Z",
				to: null,
			},
		]),
	);
	expect(
		await Effect.runPromise(
			readHttpUserLicensesFx({
				apiUrl,
				fetchFn,
			}),
		),
	).toEqual([
		{
			license,
			from: new Date("2026-10-15T00:00:00.000Z"),
			to: null,
		},
	]);
	expect(fetchFn).toHaveBeenCalledWith("https://api.serakki.test/api/licenses", {
		signal: expect.any(AbortSignal),
	});

	// A changed API payload must fail admission instead of presenting an unvalidated grant.
	fetchFn.mockResolvedValueOnce(
		Response.json([
			{
				license,
				from: "2026-10-16T00:00:00.000Z",
				to: "2026-10-15T00:00:00.000Z",
			},
		]),
	);
	await expect(
		Effect.runPromise(
			readHttpUserLicensesFx({
				apiUrl,
				fetchFn,
			}),
		),
	).rejects.toMatchObject({
		_tag: "LicenseError",
	});
});

it("cancels rejected response bodies and keeps transport failures typed", async () => {
	const response = new Response("private error details", {
		status: 403,
	});
	const cancelFn = vi.spyOn(response.body!, "cancel");
	const fetchFn = vi.fn<typeof fetch>(async () => response);
	await expect(
		Effect.runPromise(
			readHttpUserLicensesFx({
				apiUrl,
				fetchFn,
			}),
		),
	).rejects.toMatchObject({
		_tag: "LicenseError",
	});
	expect(cancelFn).toHaveBeenCalledTimes(1);
});

it("aborts a pending license read when its document lifetime is interrupted", async () => {
	let signal: AbortSignal | null | undefined;
	const fetchFn = vi.fn<typeof fetch>(async (_input, init) => {
		signal = init?.signal;
		return new Promise<Response>((_resolve, rejectFn) => {
			signal?.addEventListener("abort", () => rejectFn(signal?.reason), {
				once: true,
			});
		});
	});
	const fiber = Effect.runFork(
		readHttpUserLicensesFx({
			apiUrl,
			fetchFn,
		}),
	);
	await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
	await Effect.runPromise(Fiber.interrupt(fiber));
	expect(signal?.aborted).toBe(true);
});
