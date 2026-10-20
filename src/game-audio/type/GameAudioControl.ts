import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

export interface GameAudioControl {
	readonly requestDetailMusicFn: (resourceUid: string | undefined) => void;
	readonly playSfxEventFn: (event: PresentationSfxEventEnumSchema.Type) => void;
}
