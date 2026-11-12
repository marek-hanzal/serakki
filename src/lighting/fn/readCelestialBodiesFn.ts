import type { CelestialBody } from "~/lighting/type/CelestialBody";

/** Shared daily orbit: morning shadows right, noon behind, evening left. */
export const readCelestialBodiesFn = (time: number, strength: number): readonly CelestialBody[] => {
	const minute = ((time % 1440) + 1440) % 1440;
	const dayWeight =
		Math.max(0, Math.min(1, (minute - 315) / 90)) -
		Math.max(0, Math.min(1, (minute - 1035) / 90));
	// Night is unwrapped around midnight, so its orbit never jumps at 00:00.
	const nightMinute = minute < 720 ? minute + 1440 : minute;
	return [
		{
			kind: "sun" as const,
			angle: 315 - (minute - 360) / 4,
			strength: strength * dayWeight,
		},
		{
			kind: "moon" as const,
			angle: 315 - (nightMinute - 1080) / 4,
			strength: strength * (1 - dayWeight),
		},
	].filter((body) => body.strength > 0);
};
