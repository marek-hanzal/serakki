import { Effect } from "effect";
import { expect, it } from "vitest";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

it("cancels rejected response bodies before releasing transport and retains status plus cancellation failures", async () => {
	const events: string[] = [];
	const source: MediaUrl = {
		key: "test",
		etag: '"v1"',
		useFx: (consumeFx) =>
			Effect.acquireUseRelease(
				Effect.succeed("https://private.invalid/test"),
				consumeFx,
				() =>
					Effect.sync(() => {
						events.push("release");
					}),
			),
	};
	let cleanupFailure: Error | undefined;
	const fetchFn: typeof fetch = async (_input, options) => {
		expect(options?.headers).toEqual({
			"If-Match": '"v1"',
		});
		return new Response(
			new ReadableStream({
				cancel() {
					events.push("cancel");
					if (cleanupFailure) throw cleanupFailure;
				},
			}),
			{
				status: 409,
			},
		);
	};
	const rejected = await Effect.runPromise(Effect.result(readMediaBytesFx(source, fetchFn)));
	if (rejected._tag !== "Failure") throw Error("Expected failed HTTP status");
	expect(rejected.failure).toMatchObject({
		message: "Media download failed: 409",
	});
	expect(events).toEqual([
		"cancel",
		"release",
	]);
	events.length = 0;
	cleanupFailure = new Error("body cleanup failed");
	const failed = await Effect.runPromise(Effect.result(readMediaBytesFx(source, fetchFn)));
	if (failed._tag !== "Failure" || !(failed.failure instanceof AggregateError))
		throw Error("Expected complete failure evidence");
	expect(failed.failure.errors).toEqual([
		expect.objectContaining({
			message: "Media download failed: 409",
		}),
		cleanupFailure,
	]);
	expect(events).toEqual([
		"cancel",
		"release",
	]);
});
