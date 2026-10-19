import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect, vi } from "vitest";
import { postStripeFormFx } from "~/stripe/fx/postStripeFormFx";

it.effect("rejects malformed provider JSON without retrying or exposing its body", () =>
	Effect.gen(function* () {
		const fetchFn = vi.fn<typeof fetch>(async () => new Response("fixture-private-data"));
		const result = yield* postStripeFormFx({
			key: "fixture-private-key",
			path: "customers",
			body: "email=player%40example.test",
			idempotencyKey: "fixture-operation",
			fetchFn,
		}).pipe(Effect.result);
		expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		expect(JSON.stringify(result)).not.toContain("fixture-private");
		expect(fetchFn).toHaveBeenCalledOnce();
	}),
);
