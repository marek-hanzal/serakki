import { Clock, Effect } from "effect";
import { compactVerify, decodeProtectedHeader, type CompactVerifyGetKey } from "jose";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";
import { AuthMailError } from "../error/AuthMailError";
import { NeonAuthMailSchema } from "../schema/NeonAuthMailSchema";

/** Verify raw signed bytes before admitting a recipient, link or idempotency identity. */
export const verifyNeonAuthMailFx = Effect.fn("verifyNeonAuthMailFx")(function* ({
	request,
	keyFn,
}: {
	readonly request: Request;
	readonly keyFn: CompactVerifyGetKey;
}) {
	const bounded = yield* readBoundedCloudRequestFx({
		request,
		maxBytes: 32_768,
	}).pipe(
		Effect.mapError(
			() =>
				new AuthMailError({
					reason: "request",
				}),
		),
	);
	const raw = yield* Effect.tryPromise({
		try: () => bounded.text(),
		catch: () =>
			new AuthMailError({
				reason: "request",
			}),
	});
	const now = yield* Clock.currentTimeMillis;
	const timestamp = request.headers.get("x-neon-timestamp") ?? "";
	const signature = request.headers.get("x-neon-signature") ?? "";
	yield* Effect.tryPromise({
		try: async () => {
			if (!/^\d+$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 300_000)
				throw new Error("Stale signature.");
			const parts = signature.split(".");
			const [protectedHeader, detached, signed] = parts;
			if (parts.length !== 3 || !protectedHeader || detached !== "" || !signed)
				throw new Error("Invalid detached signature.");
			if (
				decodeProtectedHeader(signature).kid !== request.headers.get("x-neon-signature-kid")
			)
				throw new Error("Invalid signature key identity.");
			const payload = Buffer.from(
				`${timestamp}.${Buffer.from(raw).toString("base64url")}`,
			).toString("base64url");
			await compactVerify(
				`${protectedHeader}.${payload}.${signed}`,
				async (header, token) => {
					try {
						return await keyFn(header, token);
					} catch {
						throw new AuthMailError({
							reason: "unavailable",
						});
					}
				},
				{
					algorithms: [
						"EdDSA",
					],
				},
			);
		},
		catch: (cause) =>
			cause instanceof AuthMailError
				? cause
				: new AuthMailError({
						reason: "signature",
					}),
	});
	const event = yield* Effect.try({
		try: () => NeonAuthMailSchema.parse(JSON.parse(raw)),
		catch: () =>
			new AuthMailError({
				reason: "request",
			}),
	});
	if (
		event.event_id !== request.headers.get("x-neon-event-id") ||
		event.event_type !== request.headers.get("x-neon-event-type")
	)
		return yield* Effect.fail(
			new AuthMailError({
				reason: "signature",
			}),
		);
	return event;
});
