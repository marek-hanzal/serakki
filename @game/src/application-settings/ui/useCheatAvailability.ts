import { useAtomValue } from "@effect/atom-react";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";

/** Reads the one live application preference that enables cheat tooling and engine commands. */
export const useCheatAvailability = () => ({
	available: useAtomValue(CheatAvailabilityAtom),
});
