import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";

/** One session's borrowed mixer. Its owner follows sound settings and input unlock itself. */
export type GameAudioLease = Pick<
	createGameAudioRuntimeFx.Result,
	"unlockFx" | "playFx" | "setPlaylistFx" | "closeFx"
>;
