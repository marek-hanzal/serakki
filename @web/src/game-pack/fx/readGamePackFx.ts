import { Effect } from "effect";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";

interface Props {
	readonly url: string;
	readonly expectedHash: string;
	readonly expectedProjectId: string;
}

/** CDN/cache responses become game input only after exact-byte release, project and writer-major checks. */
export const readGamePackFx = Effect.fn("readGamePackFx")(
	({ url, expectedHash, expectedProjectId }: Props) =>
		Effect.tryPromise(async (signal) => {
			const location = new URL(url);
			if (
				![
					"http:",
					"https:",
				].includes(location.protocol) ||
				!/^[a-f0-9]{64}$/.test(expectedHash)
			)
				throw new Error("The game pack location or expected release hash is invalid.");
			const response = await fetch(location.href, {
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(10_000),
				]),
			});
			if (!response.ok || response.body === null) {
				await response.body?.cancel();
				throw new Error("The game pack is unavailable.");
			}
			const reader = response.body.getReader();
			const chunks: Uint8Array[] = [];
			let length = 0;
			try {
				while (true) {
					const result = await reader.read();
					if (result.done) break;
					length += result.value.byteLength;
					if (length > 32 * 1024 * 1024)
						throw new Error("The game pack exceeds its manifest limit.");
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
			const hash = Array.from(
				new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
				(byte) => byte.toString(16).padStart(2, "0"),
			).join("");
			if (hash !== expectedHash)
				throw new Error("The game pack differs from its expected release.");
			const pack = GamePackSchema.parse(
				JSON.parse(
					new TextDecoder("utf-8", {
						fatal: true,
					}).decode(bytes),
				),
			);
			if (pack.projectId !== expectedProjectId)
				throw new Error("The game pack belongs to a different project.");
			return pack;
		}).pipe(
			Effect.tap((pack) => {
				const incompatibility = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
				return incompatibility === undefined ? Effect.void : Effect.fail(incompatibility);
			}),
		),
);
