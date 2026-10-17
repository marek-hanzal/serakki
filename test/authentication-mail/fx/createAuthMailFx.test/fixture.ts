import { expect, vi } from "vitest";
import { Effect } from "effect";
import { createAuthMailFx } from "~/authentication-mail/fx/createAuthMailFx";

export const origin = "https://dev.serakki.test";

export const createFixtureFn = async ({
	name = "Serakki Dev",
}: {
	readonly name?: string;
} = {}) => {
	const accepted: {
		readonly headers: Headers;
		readonly body: Record<string, unknown>;
	}[] = [];
	const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
		expect(String(input)).toBe("https://api.resend.com/emails");
		accepted.push({
			headers: new Headers(init?.headers),
			body: JSON.parse(String(init?.body)),
		});
		return Response.json({
			id: "resend-email",
		});
	});
	const mail = await Effect.runPromise(
		createAuthMailFx({
			origin,
			assetOrigin: "https://cdn.dev.serakki.test",
			apiKey: "restricted-synthetic-key",
			sender: "auth@dev.serakki.test",
			name,
			fetchFn,
		}),
	);
	const url = new URL("/api/auth/magic-link/verify", origin);
	url.searchParams.set("token", "synthetic-one-time-token");
	url.searchParams.set("callbackURL", `${origin}/my/welcome?return=%2Fmy%2Fdashboard`);
	url.searchParams.set("newUserCallbackURL", `${origin}/my/welcome`);
	url.searchParams.set("errorCallbackURL", `${origin}/register/link-expired`);
	const message = {
		email: "player@example.test",
		url: url.href,
		token: "synthetic-one-time-token",
	};
	return {
		mail,
		message,
		accepted,
		fetchFn,
		readRequestFn: (index: number) => {
			const [input, init] = fetchFn.mock.calls[index];
			return {
				url: String(input),
				headers: new Headers(init?.headers),
				wire: String(init?.body),
			};
		},
	};
};
