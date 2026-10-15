import { Effect } from "effect";
import { z } from "zod";
import { HostedPublicationAdmissionError } from "~/hosted-publication/error/HostedPublicationAdmissionError";

/** Asset settlement is proven by one bounded immutable receipt before the database publishes metadata. */
export const activateHostedPublicationFx = Effect.fn("activateHostedPublicationFx")(function* <
	Failure,
>({
	candidate,
	expectedHash,
	requestedHash,
	publicOrigin,
	persistFx,
	fetchFn = fetch,
}: {
	readonly candidate: unknown;
	readonly expectedHash: string;
	readonly requestedHash: string;
	readonly publicOrigin: string | undefined;
	readonly persistFx: (candidate: unknown, hash: string) => Effect.Effect<void, Failure>;
	readonly fetchFn?: typeof fetch;
}) {
	if (requestedHash !== expectedHash)
		return yield* Effect.fail(
			new HostedPublicationAdmissionError({
				reason: "candidate-mismatch",
				message: "The requested publication does not match this API build.",
			}),
		);
	yield* Effect.tryPromise({
		try: async () => {
			if (!publicOrigin) throw new Error("The public pack origin is not configured.");
			const response = await fetchFn(
				`${publicOrigin}/publication-receipts/${expectedHash}.json`,
				{
					cache: "no-store",
					signal: AbortSignal.timeout(5000),
				},
			);
			if (!response.ok || !response.body) {
				await response.body?.cancel();
				throw new Error("The publication receipt is unavailable.");
			}
			const reader = response.body.getReader();
			const chunks: Uint8Array[] = [];
			let length = 0;
			try {
				while (true) {
					const result = await reader.read();
					if (result.done) break;
					length += result.value.byteLength;
					if (length > 1024)
						throw new Error("The publication receipt exceeds its metadata limit.");
					chunks.push(result.value);
				}
			} finally {
				await reader.cancel();
			}
			const bytes = new Uint8Array(length);
			let offset = 0;
			for (const chunk of chunks) {
				bytes.set(chunk, offset);
				offset += chunk.byteLength;
			}
			const receipt = z
				.strictObject({
					hash: z.string(),
				})
				.parse(
					JSON.parse(
						new TextDecoder("utf-8", {
							fatal: true,
						}).decode(bytes),
					),
				);
			if (receipt.hash !== expectedHash)
				throw new Error("The publication receipt identifies different assets.");
		},
		catch: (cause) =>
			new HostedPublicationAdmissionError({
				reason: "receipt-unavailable",
				message: "The publication assets have not been confirmed as uploaded.",
				cause,
			}),
	});
	yield* persistFx(candidate, expectedHash);
});
