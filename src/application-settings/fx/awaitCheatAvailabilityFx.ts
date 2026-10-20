import { Deferred } from "effect";
import { cheatAvailabilityReady } from "~/application-settings/deferred/cheatAvailabilityReady";
/** Waits until the initial cheat preference has been published. */
export const awaitCheatAvailabilityFx = Deferred.await(cheatAvailabilityReady);
