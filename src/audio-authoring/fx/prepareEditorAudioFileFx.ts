import { Effect, Option } from "effect";

import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import { transcodeAudioResourceFileFx } from "~/game-config-resource/fx/transcodeAudioResourceFileFx";

/** Keeps canonical Ogg/Opus unchanged; only conversion needs FFmpeg and trims silent edges. */
export const prepareEditorAudioFileFx = Effect.fn("prepareEditorAudioFileFx")(function* ({
	uid,
	source,
	target,
}: {
	readonly uid: string;
	readonly source: string;
	readonly target: string;
}) {
	const canonical = yield* validateOggOpusFileFx(source, uid).pipe(Effect.option);
	if (Option.isSome(canonical)) {
		return {
			path: source,
			size: canonical.value,
		};
	}
	yield* transcodeAudioResourceFileFx({
		skipWithoutEdgeTrim: false,
		source,
		target,
	});
	return {
		path: target,
		size: yield* validateOggOpusFileFx(target, uid),
	};
});
