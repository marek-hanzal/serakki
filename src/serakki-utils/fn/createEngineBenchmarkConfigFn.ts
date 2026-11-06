import { isMatching } from "ts-pattern";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { EngineBenchmarkScenario } from "~/serakki-utils/type/EngineBenchmarkScenario";

/** Rebind only authored identity strings; canonical parsing admits the completed fixture at the caller. */
const rebindFn = (value: unknown, from: string, to: string): unknown => {
	if (typeof value === "string") return value.replaceAll(from, to);
	if (Array.isArray(value)) return value.map((entry) => rebindFn(entry, from, to));
	if (value !== null && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([key, entry]) => [
				key.replaceAll(from, to),
				rebindFn(entry, from, to),
			]),
		);
	return value;
};

const createCourierFn = (
	source: GameConfigSchema.Type["items"][string],
	courierUid: string,
	spaceUid: string,
	height: number,
) => {
	const courier = structuredClone(source);
	for (const line of courier.production?.lines ?? [])
		for (const set of readOutcomeSetsFn(line.outcome))
			for (const roll of readOutcomeRollsFn(set))
				for (const outcome of roll.outcome)
					if (
						isMatching(
							{
								type: "item",
								target: {
									type: "position",
								},
							},
							outcome,
						)
					)
						Object.assign(outcome.target, {
							x: 1,
							y: height - 1,
						});
	return rebindFn(rebindFn(courier, "stress:courier:0", courierUid), "stress:space:0", spaceUid);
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
			items[`stress:courier:${index}`] = createCourierFn(
				template.items["stress:courier:0"],
				`stress:courier:${index}`,
				spaceUid,
				height,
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
				rebindFn(value, "stress:space:0", spaceUid),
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
