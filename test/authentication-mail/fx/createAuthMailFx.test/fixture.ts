import { expect, vi } from "vitest";
import { Effect } from "effect";
import { CompactSign, exportJWK, generateKeyPair } from "jose";
import { createAuthMailFx } from "~/authentication-mail/fx/createAuthMailFx";

export const origin = "https://dev.serakki.test";
export const authBaseUrl = "https://managed.neon.test/app/auth";
export const secret = "synthetic-auth-mail-secret-at-least-32-characters";

export const createFixtureFn = async ({
	now = Date.now(),
	callbackOrigins = [],
}: {
	readonly now?: number;
	readonly callbackOrigins?: readonly string[];
} = {}) => {
	const keys = await generateKeyPair("EdDSA");
	const jwk = {
		...(await exportJWK(keys.publicKey)),
		kid: "neon-key",
		alg: "EdDSA",
	};
	const accepted: {
		headers: Headers;
		body: Record<string, unknown>;
	}[] = [];
	const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url === `${authBaseUrl}/.well-known/jwks.json`)
			return Response.json({
				keys: [
					jwk,
				],
			});
		expect(url).toBe("https://api.resend.com/emails");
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
			authBaseUrl,
			origin,
			secret,
			apiKey: "restricted-synthetic-key",
			sender: "auth@dev.serakki.test",
			name: "Serakki Dev",
			callbackOrigins,
			fetchFn,
		}),
	);
	const event = {
		event_id: "event-identity",
		event_type: "send.magic_link",
		timestamp: new Date(now).toISOString(),
		context: {
			endpoint_id: "managed",
			project_name: "untrusted display name",
		},
		user: {
			email: "player@example.test",
			id: "account",
			name: "unused",
		},
		event_data: {
			link_type: "sign-in",
			expires_at: new Date(now + 900_000).toISOString(),
			link_url: `${authBaseUrl}/magic-link/verify?token=neon-one-time-token&callbackURL=${encodeURIComponent(`${origin}/api/registration/callback?return=%2Fmy%2Fdashboard`)}&newUserCallbackURL=${encodeURIComponent(`${origin}/api/registration/callback`)}&errorCallbackURL=${encodeURIComponent(`${origin}/register/link-expired`)}`,
		},
	};
	const requestFn = async ({
		timestamp = String(now),
		raw = JSON.stringify(event),
		eventId = event.event_id,
	}: {
		readonly timestamp?: string;
		readonly raw?: string;
		readonly eventId?: string;
	} = {}) => {
		const payload = Buffer.from(`${timestamp}.${Buffer.from(raw).toString("base64url")}`);
		const compact = await new CompactSign(payload)
			.setProtectedHeader({
				alg: "EdDSA",
				kid: "neon-key",
			})
			.sign(keys.privateKey);
		const [header, , signature] = compact.split(".");
		return new Request(`${origin}/api/auth/email`, {
			method: "POST",
			body: raw,
			headers: {
				"x-neon-signature": `${header}..${signature}`,
				"x-neon-signature-kid": "neon-key",
				"x-neon-timestamp": timestamp,
				"x-neon-event-id": eventId,
				"x-neon-event-type": "send.magic_link",
			},
		});
	};
	return {
		mail,
		requestFn,
		event,
		accepted,
		fetchFn,
	};
};
