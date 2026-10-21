import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect, vi } from "vitest";
import { verifyBrowserAccountOtpFx } from "~/authentication/fx/verifyBrowserAccountOtpFx";
const rpc = vi.hoisted(() => ({
	verifyFn: vi.fn(),
}));
vi.mock("~/authentication/serverfn/authVerifyOtpFn", () => ({
	authVerifyOtpFn: rpc.verifyFn,
}));

it.effect("preserves OTP outcomes and owns error settlement and the response body deadline", () =>
	Effect.gen(function* () {
		const input = {
			intent: "login",
			email: "player@example.test",
			otp: "012345",
		} as const;
		let settledSignal: AbortSignal | undefined;
		rpc.verifyFn.mockImplementationOnce(async ({ signal }: { signal: AbortSignal }) => {
			settledSignal = signal;
			return new Response(
				new ReadableStream({
					start(controller) {
						controller.error(new Error("Response body failed after headers."));
					},
				}),
				{
					status: 400,
				},
			);
		});
		expect(yield* verifyBrowserAccountOtpFx(input).pipe(Effect.result)).toMatchObject({
			_tag: "Success",
			success: {
				valid: false,
			},
		});
		expect(settledSignal?.aborted).toBe(true);
		expect(rpc.verifyFn).toHaveBeenCalledOnce();
		rpc.verifyFn.mockImplementationOnce(async ({ signal }: { signal: AbortSignal }) => {
			settledSignal = signal;
			throw new Response("Auth is unavailable.", {
				status: 503,
			});
		});
		expect(yield* verifyBrowserAccountOtpFx(input).pipe(Effect.result)).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(settledSignal?.aborted).toBe(true);
		expect(rpc.verifyFn).toHaveBeenCalledTimes(2);
		const started = yield* Deferred.make<void>();
		const abortedFn = vi.fn();
		rpc.verifyFn.mockImplementationOnce(
			async ({ signal }: { signal: AbortSignal }) =>
				new Response(
					new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode('{"destination":"'));
							signal.addEventListener(
								"abort",
								() => {
									abortedFn();
									controller.error(signal.reason);
								},
								{
									once: true,
								},
							);
							Effect.runSync(Deferred.succeed(started, undefined));
						},
					}),
				),
		);
		const fiber = yield* verifyBrowserAccountOtpFx(input).pipe(Effect.result, Effect.forkChild);
		yield* Deferred.await(started);
		yield* TestClock.adjust(14_999);
		expect(abortedFn).not.toHaveBeenCalled();
		yield* TestClock.adjust(1);
		expect(yield* Fiber.join(fiber)).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(abortedFn).toHaveBeenCalledOnce();
		expect(rpc.verifyFn).toHaveBeenCalledTimes(3);
	}),
);
