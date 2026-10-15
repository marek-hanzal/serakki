import { Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { readHttpUserLicensesFx } from "~/license/fx/readHttpUserLicensesFx";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<
		(input: { readonly fetch: typeof fetch; readonly signal: AbortSignal }) => Promise<unknown>
	>(),
}));
vi.mock("~/license/serverfn/LicenseServerFns", () => ({
	userLicensesFn: rpc.readFn,
}));

it("retains native decoded grant dates and the exact authenticated fetch capability", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	const grants = [
		{
			license: "pack\0\ud800",
			from: new Date("2026-10-15T00:00:00.000Z"),
			to: null,
		},
	];
	rpc.readFn.mockResolvedValue(grants);
	expect(
		await Effect.runPromise(
			readHttpUserLicensesFx({
				fetchFn,
			}),
		),
	).toBe(grants);
	expect(rpc.readFn).toHaveBeenCalledExactlyOnceWith({
		fetch: fetchFn,
		signal: expect.any(AbortSignal),
	});
});

it("cancels native rejected response bodies and keeps transport failures typed", async () => {
	const response = new Response("private error details", {
		status: 403,
	});
	const cancelFn = vi.spyOn(response.body!, "cancel");
	rpc.readFn.mockResolvedValue(response);
	await expect(
		Effect.runPromise(
			readHttpUserLicensesFx({
				fetchFn: fetch,
			}),
		),
	).rejects.toMatchObject({
		_tag: "LicenseError",
	});
	expect(cancelFn).toHaveBeenCalledOnce();
});

it("aborts a pending native license read when its document lifetime is interrupted", async () => {
	let signal: AbortSignal | undefined;
	rpc.readFn.mockImplementation(async (input) => {
		signal = input.signal;
		return new Promise((_resolveFn, rejectFn) => {
			signal?.addEventListener("abort", () => rejectFn(signal?.reason), {
				once: true,
			});
		});
	});
	const fiber = Effect.runFork(
		readHttpUserLicensesFx({
			fetchFn: fetch,
		}),
	);
	await vi.waitFor(() => expect(rpc.readFn).toHaveBeenCalledOnce());
	await Effect.runPromise(Fiber.interrupt(fiber));
	expect(signal?.aborted).toBe(true);
});
