import { isMatching, P } from "ts-pattern";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { EngineBenchmarkScenario } from "~/serakki-utils/type/EngineBenchmarkScenario";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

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

const invalidFn = (diagnostic: string) => ({
	ok: false as const,
	diagnostic,
});

/** Build the small gameplay palette before any Board placement policy runs. */
const createGameplayItemsFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
	budget: NonNullable<EngineBenchmarkScenario["gameplay"]>,
) => {
	const items: Record<string, ItemSchema.Type> = {};
	const cloneFn = (source: unknown, from: string, to: string) =>
		ItemSchema.safeParse(rebindFn(source, from, to));
	const retimeFn = (item: ItemSchema.Type, intervalMs: number): ItemSchema.Type => ({
		...item,
		interval: item.interval?.map((interval) => ({
			...interval,
			intervalMs,
		})),
	});
	for (const role of [
		"clock",
		"fuel",
		"passive",
	]) {
		const cloned = cloneFn(
			template.items[`stress:${role}`],
			`stress:${role}`,
			`gameplay:${role}`,
		);
		if (!cloned.success) return invalidFn(cloned.error.message);
		items[cloned.data.uid] = cloned.data;
	}
	for (const [sourceUid, from, to, period] of [
		[
			"stress:lifetime:0",
			"stress:lifetime:0",
			"gameplay:lifetime",
			20_000,
		],
		[
			"stress:phase-off",
			"stress:phase-",
			"gameplay:phase-",
			15_000,
		],
		[
			"stress:phase-on",
			"stress:phase-",
			"gameplay:phase-",
			15_000,
		],
	] as const) {
		const cloned = cloneFn(template.items[sourceUid], from, to);
		if (!cloned.success) return invalidFn(cloned.error.message);
		if (!cloned.data.interval)
			return invalidFn(`Benchmark blueprint has no Intervals: ${sourceUid}`);
		items[cloned.data.uid] = retimeFn(cloned.data, period);
	}
	for (const [name, period] of [
		[
			"fast",
			undefined,
		],
		[
			"1000",
			1_000,
		],
		[
			"2000",
			2_000,
		],
	] as const) {
		const cloned = cloneFn(
			template.items["stress:pulse:0"],
			"stress:pulse:0",
			`gameplay:pulse:${name}`,
		);
		if (!cloned.success) return invalidFn(cloned.error.message);
		const pulse = cloned.data;
		if (!pulse.interval || !pulse.conditions.some(({ uid }) => uid === "gate"))
			return invalidFn("Pulse blueprint is missing its Intervals or Counter gate");
		const gated: ItemSchema.Type = {
			...pulse,
			conditions: pulse.conditions.map((condition) =>
				condition.uid !== "gate"
					? condition
					: {
							...condition,
							root: {
								type: "group",
								uid: "gate:board",
								title: "Local Board gate",
								operator: "and",
								children: [
									condition.root,
									{
										type: "range",
										query: {
											selector: {
												type: "item",
												itemUid: "gameplay:clock",
											},
											distance: "any",
										},
										min: 1,
										not: false,
									},
									{
										type: "pattern",
										cells: [
											{
												dx: 1,
												dy: 0,
												expect: {
													type: "any",
												},
											},
										],
										not: false,
									},
								],
							},
						},
			),
		};
		items[gated.uid] = period === undefined ? gated : retimeFn(gated, period);
	}
	for (const [name, runtimeMs] of [
		[
			"fast",
			30_000,
		],
		[
			"slow",
			120_000,
		],
	] as const) {
		const cloned = cloneFn(
			rebindFn(template.items["stress:job:0"], "stress:phase-", "gameplay:phase-"),
			"stress:job:0",
			`gameplay:job:${name}`,
		);
		if (!cloned.success) return invalidFn(cloned.error.message);
		const job = cloned.data;
		if (!job.production) return invalidFn("Job blueprint is missing its Production");
		items[job.uid] = {
			...job,
			production: {
				...job.production,
				lines: job.production.lines.map((line) => ({
					...line,
					runtimeMs,
				})),
			},
		};
	}
	for (let family = 0; family < budget.moversPerBoard; family++) {
		for (const side of [
			"a",
			"b",
		]) {
			const cloned = cloneFn(
				template.items[`stress:anchor:0:${side}`],
				"stress:anchor:0",
				`gameplay:anchor:${family}`,
			);
			if (!cloned.success) return invalidFn(cloned.error.message);
			items[cloned.data.uid] = cloned.data;
		}
		const cloned = cloneFn(
			rebindFn(
				template.items["stress:move:0"],
				"stress:anchor:0",
				`gameplay:anchor:${family}`,
			),
			"stress:move:0",
			`gameplay:move:${family}`,
		);
		if (!cloned.success) return invalidFn(cloned.error.message);
		if (!cloned.data.interval) return invalidFn("Mover blueprint is missing its Intervals");
		items[cloned.data.uid] = retimeFn(cloned.data, 2_000);
	}
	for (const [index, room] of scenario.rooms.entries()) {
		if (index * 10 >= budget.productionOwners) break;
		const { height } = room;
		const spaceUid = room.uid ?? `gameplay:space:${index}`;
		const cloned = cloneFn(
			rebindFn(
				rebindFn(template.items["stress:courier:0"], "stress:fuel", "gameplay:fuel"),
				"stress:space:0",
				spaceUid,
				height - 1,
			),
			"stress:courier:0",
			`gameplay:courier:${index}`,
		);
		if (!cloned.success) return invalidFn(cloned.error.message);
		const courier = cloned.data;
		if (!courier.production) return invalidFn("Courier blueprint is missing its Production");
		items[courier.uid] = {
			...courier,
			production: {
				...courier.production,
				lines: courier.production.lines.map((line) => ({
					...line,
					runtimeMs: 30_000,
				})),
			},
		};
	}
	return {
		ok: true as const,
		items,
	};
};

/** Gameplay budgets use detached blueprints; the authored stress template stays unchanged. */
const createGameplayConfigFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
	budget: NonNullable<EngineBenchmarkScenario["gameplay"]>,
) => {
	const blueprints = createGameplayItemsFn(template, scenario, budget);
	if (!blueprints.ok) return blueprints;
	const { items } = blueprints;
	if (Math.ceil(budget.productionOwners / 10) > scenario.rooms.length)
		return invalidFn("Gameplay production budget exceeds the available factory Boards");
	const spaces = [];
	for (const [index, { uid, width, height, fill, activity }] of scenario.rooms.entries()) {
		const spaceUid = uid ?? `gameplay:space:${index}`;
		const count = Math.floor(width * height * fill);
		const targetActive = Math.floor(count * activity);
		const factories = Math.min(10, Math.max(0, budget.productionOwners - index * 10));
		const board: SpaceSchema.Type["board"] = [];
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
		placeFn("gameplay:clock", 0, height - 1);
		placeFn("gameplay:phase-off", 3, height - 1);
		if (factories > 0) {
			placeFn("gameplay:fuel", 1, height - 1);
			placeFn(`gameplay:courier:${index}`, 2, height - 1);
		}
		for (let family = 0; family < budget.moversPerBoard; family++) {
			const columns = Math.floor(width / 4);
			const x = (family % columns) * 4;
			const y = Math.floor(family / columns);
			if (y >= height - 2) return invalidFn("Gameplay mover lanes do not fit this Board");
			placeFn(`gameplay:anchor:${family}:a`, x, y);
			placeFn(`gameplay:move:${family}`, x + 1, y);
			placeFn(`gameplay:anchor:${family}:b`, x + 3, y);
			vacancies.add(y * width + x + 2);
		}
		const slowJobs = Math.min(2, Math.max(0, factories - 1));
		const remainingFactories = Array.from(
			{
				length: Math.max(0, factories - 1),
			},
			(_, factory) => (factory < slowJobs ? "gameplay:job:slow" : "gameplay:job:fast"),
		);
		let fast = budget.fastOwnersPerBoard - 1;
		let remainingActive = targetActive - 2 - budget.moversPerBoard - factories - fast;
		if (remainingActive < 0 || count + vacancies.size > width * height)
			return invalidFn("Gameplay activity and occupancy budgets do not fit this Board");
		let variant = 0;
		for (let cell = 0; board.length < count && cell < width * height; cell++) {
			if (occupied.has(cell) || vacancies.has(cell)) continue;
			let role = remainingFactories.shift();
			if (role === undefined && fast > 0) {
				role = "gameplay:pulse:fast";
				fast--;
			} else if (role === undefined && remainingActive > 0) {
				role = [
					"gameplay:pulse:1000",
					"gameplay:pulse:2000",
					"gameplay:lifetime",
				][variant++ % 3];
				remainingActive--;
			}
			placeFn(role ?? "gameplay:passive", cell % width, Math.floor(cell / width));
		}
		if (board.length !== count || remainingFactories.length || fast || remainingActive)
			return invalidFn("Gameplay Board layout did not realize its requested population");
		const rebound = Object.fromEntries(
			Object.entries(template.spaces[0]).map(([key, value]) => [
				key,
				rebindFn(value, "stress:space:0", spaceUid, height - 1),
			]),
		);
		spaces.push({
			...rebound,
			uid: spaceUid,
			title: `Gameplay area ${index}`,
			width,
			height,
			board,
		});
	}
	const current = spaces[scenario.current];
	const first = scenario.rooms[0];
	if (!first || !current) return invalidFn("Gameplay benchmark needs a valid current Board");
	return {
		ok: true as const,
		config: {
			...template,
			items,
			spaces,
			meta: {
				...template.meta,
				defaultSpaceSize: {
					width: first.width,
					height: first.height,
				},
			},
			start: {
				...template.start,
				currentSpaceUid: current.uid,
				initialSpaceUids: spaces.map(({ uid }) => uid),
			},
		},
	};
};

/** Preserve real repeating mechanics while scaling room footprints, occupancy and active populations. */
export const createEngineBenchmarkConfigFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
) => {
	if (!template.spaces[0] || !scenario.rooms[scenario.current])
		return invalidFn("Benchmark needs a blueprint Space and a valid current room");
	if (scenario.gameplay) return createGameplayConfigFn(template, scenario, scenario.gameplay);
	const items: Record<string, unknown> = {
		...template.items,
	};
	const spaces = scenario.rooms.map(({ uid, width, height, fill, activity }, index) => {
		const spaceUid = uid ?? `stress:space:${index}`;
		const count = Math.floor(width * height * fill);
		const targetActive = Math.floor(count * activity);
		const enabled = targetActive >= 3;
		const board: SpaceSchema.Type["board"] = [];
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
							"stress:pulse:0",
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
		};
	});
	return {
		ok: true as const,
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
