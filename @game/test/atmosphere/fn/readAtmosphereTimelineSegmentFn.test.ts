import { expect, it } from "vitest";
import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { GameClock } from "~/game-time/constant/GameClock";

const durationMs = 2 * GameClock.HourMs;
const openingMs = 23 * GameClock.HourMs;
const targetMs = GameClock.HourMs;

const timelineFn = (precedingHour: number, blendDurationMs: number) => {
	const frame = {
		maxBrightness: 1,
		bloom: 0,
		saturation: 1,
		board: {
			color: "#FFFFFF",
			intensity: 1,
		},
		items: {
			color: "#FFFFFF",
			intensity: 1,
		},
	};
	return {
		shadowCapacity: 1,
		phases: [
			{
				uid: 1,
				title: "Morning",
				timeOfDayMs: targetMs,
				frame: {
					...frame,
					bloom: 1,
				},
				blend: {
					durationMs: blendDurationMs,
				},
			},
			{
				uid: 2,
				title: "Night",
				timeOfDayMs: precedingHour * GameClock.HourMs,
				frame,
				blend: {
					durationMs: 0,
				},
			},
		],
	};
};

it.each([22, 23])("samples the full midnight handoff with a preceding phase at %d:00", (hour) => {
	const lighting = AtmosphereLightingSchema.parse(timelineFn(hour, durationMs));
	const [morning, night] = lighting.phases;
	const from = night;
	const to = morning;
	const readFn = (timeOfDayMs: number) => readAtmosphereTimelineSegmentFn(lighting, timeOfDayMs);

	expect(readFn(openingMs - 1)).toEqual({ from: hour === 23 ? to : from });
	expect(readFn(openingMs)).toEqual({ from });
	expect(readFn(openingMs + 1)).toEqual({
		from,
		to,
		progress: 1 / durationMs,
	});
	expect(readFn(0)).toEqual({
		from,
		to,
		progress: 0.5,
	});
	expect(readFn(targetMs - 1)).toEqual({
		from,
		to,
		progress: (durationMs - 1) / durationMs,
	});
	expect(readFn(targetMs)).toEqual({ from: to });
});

it("rejects a midnight blend that exceeds the full gap by one millisecond", () => {
	const result = AtmosphereLightingSchema.safeParse(timelineFn(23, durationMs + 1));
	expect(result.error?.issues[0]?.path).toEqual([
		"phases",
		0,
		"blend",
		"durationMs",
	]);
});
