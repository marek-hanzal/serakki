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

it.effect(
	"keeps the entire OTP response body inside the deadline and cancels accepted-header reads",
	() =>
		Effect.gen(function* () {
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
			const fiber = yield* verifyBrowserAccountOtpFx({
				intent: "login",
				email: "player@example.test",
				otp: "012345",
			}).pipe(Effect.result, Effect.forkChild);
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
			expect(rpc.verifyFn).toHaveBeenCalledOnce();
		}),
);
