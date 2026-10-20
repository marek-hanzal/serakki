import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";

const origin = "https://dev.serakki.test";
const secret = "native-auth-test-secret-at-least-32-characters";
const callback = `${origin}/my/welcome`;

it("rejects unconfigured Auth without acquiring persistence or contacting a provider", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", fetchFn);
	const auth = await Effect.runPromise(
		createHostedAuthFx({
			database: undefined,
			origin,
			secret,
		}),
	);
	expect(auth.configured).toBe(false);
	expect(
		await Effect.runPromise(auth.readSessionFx(new Request(callback)).pipe(Effect.result)),
	).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(fetchFn).not.toHaveBeenCalled();
});
