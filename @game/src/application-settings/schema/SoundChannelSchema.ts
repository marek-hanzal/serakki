import { z } from "zod";

export const SoundChannelSchema = z.enum([
	"master",
	"music",
	"sfx",
]);
export type SoundChannelSchema = typeof SoundChannelSchema;
export namespace SoundChannelSchema {
	export type Type = z.infer<SoundChannelSchema>;
}
