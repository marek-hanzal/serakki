import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

export interface GameAudioControl {
	readonly playSfxEventFn: (event: PresentationSfxEventEnumSchema.Type) => void;
}
