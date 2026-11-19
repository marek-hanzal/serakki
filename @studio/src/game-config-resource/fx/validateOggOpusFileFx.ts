import { open, stat } from "node:fs/promises";
import { Effect } from "effect";

import { hasOggOpusHeadersFn } from "~studio/game-config-resource/fn/hasOggOpusHeadersFn";

const HeaderBytes = 256 * 1024;

/** Validates bounded Ogg/Opus headers and the presence of one audio packet. */
export const validateOggOpusFileFx = Effect.fn("validateOggOpusFileFx")(
	(path: string, resourceUid: number) =>
		Effect.tryPromise({
			try: async () => {
				const info = await stat(path);
				if (!info.isFile() || info.size < 1)
					throw new Error(`Audio ${resourceUid} must be a valid Ogg/Opus file.`);
				const file = await open(path, "r");
				try {
					const header = Buffer.alloc(Math.min(HeaderBytes, info.size));
					const { bytesRead } = await file.read(header, 0, header.length, 0);
					if (!hasOggOpusHeadersFn(header.subarray(0, bytesRead)))
						throw new Error(`Audio ${resourceUid} must be a valid Ogg/Opus file.`);
					return Number(info.size);
				} finally {
					await file.close();
				}
			},
			catch: (cause) =>
				cause instanceof Error && cause.message.startsWith(`Audio ${resourceUid}`)
					? cause
					: new Error(`Audio ${resourceUid} must be a valid Ogg/Opus file.`, {
							cause,
						}),
		}),
);
