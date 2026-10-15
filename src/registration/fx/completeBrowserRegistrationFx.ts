import { Effect } from "effect";
import { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { RegistrationError } from "../error/RegistrationError";

/** Only a decoded successful completion response admits the verified account into the page. */
export const completeBrowserRegistrationFx = Effect.fn("completeBrowserRegistrationFx")(function* ({
	apiUrl,
	fetchFn = fetch,
}: {
	readonly apiUrl: string | undefined;
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new RegistrationError({
		reason: "unavailable",
	});
	if (!apiUrl) return yield* Effect.fail(unavailable);
	return yield* Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			// Fetch and body decoding share one signal until the complete transport settles.
			try: async (signal) => {
				const response = await fetchFn(
					`${apiUrl.replace(/\/$/, "")}/registration/complete`,
					{
						method: "POST",
						credentials: "include",
						headers: {
							"Content-Type": "application/json",
						},
						body: "{}",
						signal,
					},
				);
				return {
					ok: response.ok,
					status: response.status,
					body: response.ok ? await response.json() : undefined,
				};
			},
			catch: () => unavailable,
		});
		if (!response.ok)
			return yield* Effect.fail(
				new RegistrationError({
					reason: response.status === 401 ? "session" : "unavailable",
				}),
			);

		const parsed = AuthenticatedUserSchema.safeParse(response.body);
		if (!parsed.success) return yield* Effect.fail(unavailable);
		return parsed.data;
	}).pipe(
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () => Effect.fail(unavailable),
		}),
	);
});
