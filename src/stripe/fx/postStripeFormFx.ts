import { Clock, Effect, Schedule } from "effect";
import { StripeError } from "../error/StripeError";

export namespace postStripeFormFx {
	export interface Props {
		readonly key: string;
		readonly path: string;
		readonly body: string;
		readonly idempotencyKey: string;
		readonly fetchFn: typeof fetch;
		readonly until?: number;
	}
}

/** Retries identical form bytes; provider bodies and request causes never escape this boundary. */
export const postStripeFormFx = Effect.fn("postStripeFormFx")(function* (
	props: postStripeFormFx.Props,
) {
	const unavailable = new StripeError({
		reason: "unavailable",
	});
	const transient = new StripeError({
		reason: "unavailable",
	});
	const source = new StripeError({
		reason: "source",
	});
	return yield* Effect.gen(function* () {
		if (props.until !== undefined) {
			// Every attempt must finish inside the retained-key window, including retries.
			const now = yield* Clock.currentTimeMillis;
			if (!Number.isFinite(props.until) || now + 4_000 >= props.until)
				return yield* Effect.fail(unavailable);
		}
		return yield* Effect.tryPromise({
			try: async (signal): Promise<unknown> => {
				const response = await props.fetchFn(`https://api.stripe.com/v1/${props.path}`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${props.key}`,
						"Stripe-Version": "2026-09-30.endive",
						"Content-Type": "application/x-www-form-urlencoded",
						"Idempotency-Key": props.idempotencyKey,
					},
					body: props.body,
					redirect: "error",
					signal,
				});
				if (!response.ok) {
					await response.body?.cancel().catch(() => undefined);
					const retry = response.headers.get("Stripe-Should-Retry");
					throw retry === "true" ||
						(retry !== "false" &&
							(response.status === 409 ||
								response.status === 429 ||
								response.status >= 500))
						? transient
						: unavailable;
				}
				return await response.json();
			},
			catch: (cause) => {
				if (cause instanceof StripeError) return cause;
				if (cause instanceof SyntaxError) return source;
				return transient;
			},
		});
	}).pipe(
		Effect.timeoutOrElse({
			duration: 4_000,
			orElse: () => Effect.fail(transient),
		}),
		Effect.retry({
			times: 2,
			schedule: Schedule.exponential(500).pipe(Schedule.jittered),
			while: (error) => error === transient,
		}),
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () => Effect.fail(unavailable),
		}),
	);
});
