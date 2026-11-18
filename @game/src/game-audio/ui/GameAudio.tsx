import type { PropsWithChildren } from "react";

import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { useGameAudioController } from "~/game-audio/ui/useGameAudioController";

export const GameAudio = ({ children }: PropsWithChildren) => {
	const { control } = useGameAudioController();
	return <GameAudioContext.Provider value={control}>{children}</GameAudioContext.Provider>;
};
