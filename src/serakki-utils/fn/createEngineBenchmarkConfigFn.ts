import { isMatching, P } from "ts-pattern";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { EngineBenchmarkScenario } from "~/serakki-utils/type/EngineBenchmarkScenario";

/** Rebind fixture identities and their authored bottom-row Drop targets. */
const rebindFn = (value: unknown, from: string, to: string, bottomRow?: number): unknown => {
	if (typeof value === "string") return value.replaceAll(from, to);
	if (Array.isArray(value)) return value.map((entry) => rebindFn(entry, from, to, bottomRow));
	if (
		bottomRow !== undefined &&
		isMatching(
			{
				type: "position",
				spaceUid: from,
				x: P.number,
				y: P.number,
			},
			value,
		)
	)
		return {
			...value,
			spaceUid: to,
			y: bottomRow,
		};
	if (value !== null && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([key, entry]) => [
				key.replaceAll(from, to),
				rebindFn(entry, from, to, bottomRow),
			]),
		);
	return value;
};

/** Preserve real repeating mechanics while scaling room footprints, occupancy and active populations. */
export const createEngineBenchmarkConfigFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
) => {
	const items: Record<string, unknown> = {
		...template.items,
	};
	const spaces = scenario.rooms.map(({ uid, width, height, fill, activity }, index) => {
		const spaceUid = uid ?? `stress:space:${index}`;
		const count = Math.floor(width * height * fill);
		const targetActive = Math.floor(count * activity);
		const enabled = targetActive >= 3;
		const board: {
			itemUid: string;
			x: number;
			y: number;
		}[] = [];
		const occupied = new Set<number>();
		const vacancies = new Set<number>();
		const placeFn = (itemUid: string, x: number, y: number) => {
			board.push({
				itemUid,
				x,
				y,
			});
			occupied.add(y * width + x);
		};
		if (enabled) {
			placeFn("stress:clock", 0, height - 1);
			placeFn("stress:fuel", 1, height - 1);
			placeFn(`stress:courier:${index}`, 2, height - 1);
			placeFn("stress:phase-off", 3, height - 1);
			// The Space Reaction consumes the ready marker in the step that spawns it.
			vacancies.add((height - 1) * width + 4);
			items[`stress:courier:${index}`] = rebindFn(
				rebindFn(
					template.items["stress:courier:0"],
					"stress:courier:0",
					`stress:courier:${index}`,
				),
				"stress:space:0",
				spaceUid,
				height - 1,
			);
		}
		const movers = enabled
			? Math.min(Math.floor((targetActive - 2) / 4), Math.floor(width / 4) * (height - 2))
			: 0;
		for (let family = 0; family < movers; family++) {
			const x = (family % Math.floor(width / 4)) * 4;
			const y = Math.floor(family / Math.floor(width / 4));
			for (const suffix of [
				"a",
				"b",
			])
				items[`stress:anchor:${family}:${suffix}`] = rebindFn(
					template.items[`stress:anchor:0:${suffix}`],
					"stress:anchor:0",
					`stress:anchor:${family}`,
				);
			items[`stress:move:${family}`] = rebindFn(
				rebindFn(template.items["stress:move:0"], "stress:move:0", `stress:move:${family}`),
				"stress:anchor:0",
				`stress:anchor:${family}`,
			);
			placeFn(`stress:anchor:${family}:a`, x, y);
			placeFn(`stress:move:${family}`, x + 1, y);
			placeFn(`stress:anchor:${family}:b`, x + 3, y);
			vacancies.add(y * width + x + 2);
		}
		let remainingActive = enabled ? targetActive - movers - 2 : 0;
		let variant = 0;
		for (let cell = 0; board.length < count && cell < width * height; cell++) {
			if (occupied.has(cell) || vacancies.has(cell)) continue;
			const role =
				remainingActive > 0
					? [
							"stress:job:0",
							"stress:reaction:0",
							"stress:lifetime:0",
						][variant++ % 3]
					: "stress:passive";
			if (remainingActive > 0) remainingActive--;
			placeFn(role, cell % width, Math.floor(cell / width));
		}
		const rebound = Object.fromEntries(
			Object.entries(template.spaces[0]).map(([key, value]) => [
				key,
				rebindFn(value, "stress:space:0", spaceUid, height - 1),
			]),
		);
		return {
			...rebound,
			uid: spaceUid,
			title: `Area ${index}`,
			width,
			height,
			board,
			interval: enabled ? rebound.interval : undefined,
			reactions: enabled ? rebound.reactions : [],
		};
	});
	return {
		config: {
			...template,
			meta: {
				...template.meta,
				defaultSpaceSize: {
					width: 17,
					height: 15,
				},
			},
			items,
			spaces,
			start: {
				...template.start,
				currentSpaceUid: spaces[scenario.current].uid,
				initialSpaceUids: spaces.map(({ uid }) => uid),
			},
		},
	};
};
