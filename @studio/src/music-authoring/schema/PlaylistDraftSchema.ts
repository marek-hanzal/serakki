import { z } from "zod";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Default-on-start is a draft projection; the saved default belongs to `music.defaultPlaylistUid`. */
export const PlaylistDraftSchema = MusicPlaylistSchema.extend({
	uid: IdSchema,
	isDefault: z.boolean(),
});
export type PlaylistDraftSchema = typeof PlaylistDraftSchema;
export namespace PlaylistDraftSchema {
	export type Type = z.infer<PlaylistDraftSchema>;
}
