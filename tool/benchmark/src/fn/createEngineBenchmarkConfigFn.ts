// long-file: 589 lines; one benchmark project binds role UIDs, recipes and Board populations from the same scenario.
import { createBoardEntranceFn } from "../../../engine-run/src/world/fn/createBoardEntranceFn";
import type { z } from "zod";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { createUltraEngineBenchmarkConfigFn } from "~benchmark/fn/createUltraEngineBenchmarkConfigFn";

/** Rebind authored UID fields only; quantities, periods, coordinates and Counter values are data. */
const rebindFn = (
	value: unknown,
	identities: ReadonlyMap<number, number>,
	bottomRow?: number,
	field = "",
): unknown => {
	if (typeof value === "number")
		return field === "uid" ||
			field.endsWith("Uid") ||
			field === "available" ||
			field === "runWhile" ||
			field === "groups"
			? (identities.get(value) ?? value)
			: value;
	if (Array.isArray(value))
		return value.map((entry) => rebindFn(entry, identities, bottomRow, field));
	if (
		bottomRow !== undefined &&
		isMatching(
			{
				type: "position",
				spaceUid: P.number,
				x: P.number,
				y: P.number,
			},
			value,
		)
	)
		return {
			...value,
			spaceUid: identities.get(value.spaceUid) ?? value.spaceUid,
			y: bottomRow,
		};
	if (value !== null && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([key, entry]) => [
				key,
				rebindFn(entry, identities, bottomRow, key),
			]),
		);
	return value;
};
const invalidFn = (diagnostic: string) => ({
	ok: false as const,
	diagnostic,
});

/** Board layout owns lane vacancies and exact authored spawn order, independently of blueprint cloning. */
const createBoardFn = ({
	width,
	height,
	fill,
	initial,
	lanes,
	factoryUids,
	recurringUids,
	fastUid,
	fastOwners,
	activeOwners,
	passiveUid,
	validatePopulation,
}: {
	readonly width: number;
	readonly height: number;
	readonly fill: number;
	readonly initial: z.infer<typeof SpaceSchema>["board"];
	readonly lanes: readonly {
		readonly left: number;
		readonly mover: number;
		readonly right: number;
	}[];
	readonly factoryUids: readonly number[];
	readonly recurringUids: readonly number[];
	readonly fastUid: number;
	readonly fastOwners: number;
	readonly activeOwners: number;
	readonly passiveUid: number;
	readonly validatePopulation: boolean;
}) => {
	const board: z.infer<typeof SpaceSchema>["board"] = initial.map((entry) => ({
		...entry,
	}));
	const occupied = new Set(board.map(({ x, y }) => y * width + x)),
		vacancies = new Set<number>();
	const placeFn = (itemUid: number, x: number, y: number) => {
		board.push({
			itemUid,
			x,
			y,
		});
		occupied.add(y * width + x);
	};
	for (const [family, lane] of lanes.entries()) {
		const columns = Math.floor(width / 4),
			x = (family % columns) * 4,
			y = Math.floor(family / columns);
		if (y >= height - 2) return invalidFn("Gameplay mover lanes do not fit this Board");
		placeFn(lane.left, x, y);
		placeFn(lane.mover, x + 1, y);
		placeFn(lane.right, x + 3, y);
		vacancies.add(y * width + x + 2);
	}
	const count = Math.floor(width * height * fill);
	let fast = fastOwners,
		active = activeOwners,
		variant = 0,
		factoryIndex = 0;
	if (validatePopulation && (active < 0 || count + vacancies.size > width * height))
		return invalidFn("Gameplay activity and occupancy budgets do not fit this Board");
	for (let cell = 0; board.length < count && cell < width * height; cell++) {
		if (occupied.has(cell) || vacancies.has(cell)) continue;
		let role = factoryUids[factoryIndex];
		if (role !== undefined) factoryIndex++;
		if (role === undefined && fast > 0) {
			role = fastUid;
			fast--;
		} else if (role === undefined && active > 0) {
			role = recurringUids[variant++ % recurringUids.length];
			active--;
		}
		placeFn(role ?? passiveUid, cell % width, Math.floor(cell / width));
	}
	if (
		validatePopulation &&
		(board.length !== count || factoryIndex !== factoryUids.length || fast !== 0 || active !== 0)
	)
		return invalidFn("Gameplay Board layout did not realize its requested population");
	return {
		ok: true as const,
		board,
	};
};

/** Preserve the authored workload while issuing numeric project UIDs for detached blueprint clones. */
export const createEngineBenchmarkConfigFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
) => {
	if (scenario.ultra) return createUltraEngineBenchmarkConfigFn(template, scenario);
	const blueprint = template.spaces[0];
	if (!blueprint || !scenario.rooms[scenario.current])
		return invalidFn("Benchmark needs a blueprint Space and a valid current room");
	const U = EngineBenchmarkUids;
	const budget = scenario.gameplay;
	let nextUid = Math.max(U.lastUid, ...scenario.rooms.map(({ uid }) => uid ?? 0));
	const roles = new Map<string, number>(
		budget
			? []
			: [
					[
						"anchor:0:a",
						U.items.anchor_0_a,
					],
					[
						"anchor:0:b",
						U.items.anchor_0_b,
					],
					[
						"move:0",
						U.items.move_0,
					],
					[
						"courier:0",
						U.items.courier_0,
					],
					[
						"space:0",
						U.space,
					],
				],
	);
	// These names select cold synthetic roles; no role name crosses into authored/runtime identities.
	const roleFn = (name: string): number => {
		const found = roles.get(name);
		if (found !== undefined) return found;
		const uid = ++nextUid;
		roles.set(name, uid);
		return uid;
	};
	const spaces: z.infer<typeof SpaceSchema>[] = scenario.rooms.map(
		({ uid, width, height }, index) => ({
			...blueprint,
			uid: uid ?? roleFn(`space:${index}`),
			title: `${budget ? "Gameplay area" : "Area"} ${index}`,
			width,
			height,
			board: [],
		}),
	);
	const items: Record<number, ItemSchema.Type> = budget
		? {}
		: {
				...template.items,
			};
	let diagnostic: string | undefined;
	const defineFn = (
		sourceUid: number,
		name: string,
		references: readonly (readonly [
			number,
			number,
		])[] = [],
		bottomRow?: number,
	) => {
		const source = template.items[sourceUid];
		if (!source) {
			diagnostic ??= `Missing benchmark blueprint ${sourceUid}`;
			return;
		}
		const identities = new Map(references);
		identities.set(source.uid, roleFn(name));
		// Counter bindings and group membership refer to shared catalogs. Only nested owned definitions are fresh.
		const collectFn = (value: unknown): void => {
			if (Array.isArray(value)) {
				for (const child of value) collectFn(child);
				return;
			}
			if (value === null || typeof value !== "object") return;
			for (const [key, child] of Object.entries(value)) {
				if (key === "counters") continue;
				if (key === "uid" && typeof child === "number") {
					if (!identities.has(child)) identities.set(child, ++nextUid);
				} else collectFn(child);
			}
		};
		collectFn(source);
		const parsed = ItemSchema.safeParse(rebindFn(source, identities, bottomRow));
		if (!parsed.success) {
			diagnostic ??= parsed.error.message;
			return;
		}
		const roleTitle = match(name)
			.with("phaseOff", () => "phase-off")
			.with("phaseOn", () => "phase-on")
			.otherwise((role) => role);
		items[parsed.data.uid] = {
			...parsed.data,
			title: `${budget ? "gameplay" : "stress"}:${roleTitle}`,
		};
	};
	const retimeFn = (name: string, intervalMs: number) => {
		const item = items[roleFn(name)];
		if (!item?.interval) {
			diagnostic ??= `Benchmark blueprint has no Intervals: ${name}`;
			return;
		}
		items[item.uid] = {
			...item,
			interval: item.interval.map((interval) => ({
				...interval,
				intervalMs,
			})),
		};
	};
	const durationFn = (name: string, runtimeMs: number) => {
		const item = items[roleFn(name)];
		if (!item?.production) {
			diagnostic ??= `Benchmark blueprint has no Production: ${name}`;
			return;
		}
		items[item.uid] = {
			...item,
			production: {
				...item.production,
				lines: item.production.lines.map((line) => ({
					...line,
					runtimeMs,
				})),
			},
		};
	};
	const itemUidFn = (name: string) =>
		budget
			? roleFn(name)
			: ({
					clock: U.items.clock,
					fuel: U.items.fuel,
					phaseOff: U.items.phase_off,
					passive: U.items.passive,
					job: U.items.job_0,
					pulse: U.items.pulse_0,
					lifetime: U.items.lifetime_0,
				}[name] ?? roleFn(name));
	if (budget) {
		if (Math.ceil(budget.productionOwners / 10) > scenario.rooms.length)
			return invalidFn("Gameplay production budget exceeds the available factory Boards");
		for (const [source, name] of [
			[
				U.items.clock,
				"clock",
			],
			[
				U.items.fuel,
				"fuel",
			],
			[
				U.items.passive,
				"passive",
			],
		] as const)
			defineFn(source, name);
		defineFn(U.items.lifetime_0, "lifetime");
		retimeFn("lifetime", 20_000);
		const phases = [
			[
				U.items.phase_off,
				"phaseOff",
			],
			[
				U.items.phase_on,
				"phaseOn",
			],
		] as const;
		for (const [, name] of phases) roleFn(name);
		for (const [source, name] of phases) {
			defineFn(source, name, [
				[
					U.items.phase_off,
					roleFn("phaseOff"),
				],
				[
					U.items.phase_on,
					roleFn("phaseOn"),
				],
			]);
			retimeFn(name, 15_000);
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
			const role = `pulse:${name}`;
			defineFn(U.items.pulse_0, role);
			const pulse = items[roleFn(role)];
			const condition = pulse?.conditions[0];
			if (!pulse?.interval || !condition)
				return invalidFn("Pulse blueprint is missing its Intervals or Counter gate");
			items[pulse.uid] = {
				...pulse,
				conditions: pulse.conditions.map((entry) =>
					entry.uid !== condition.uid
						? entry
						: {
								...entry,
								root: {
									type: "group",
									uid: ++nextUid,
									title: "Local Board gate",
									operator: "and",
									not: false,
									children: [
										entry.root,
										{
											type: "range",
											query: {
												selector: {
													type: "item",
													itemUid: roleFn("clock"),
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
			if (period !== undefined) retimeFn(role, period);
		}
		for (const [name, duration] of [
			[
				"fast",
				30_000,
			],
			[
				"slow",
				120_000,
			],
		] as const) {
			defineFn(U.items.job_0, `job:${name}`, [
				[
					U.items.phase_off,
					roleFn("phaseOff"),
				],
				[
					U.items.phase_on,
					roleFn("phaseOn"),
				],
			]);
			durationFn(`job:${name}`, duration);
		}
	}
	const maxMovers =
		budget?.moversPerBoard ??
		Math.max(
			...scenario.rooms.map(({ width, height, fill, activity }) => {
				const active = Math.floor(Math.floor(width * height * fill) * activity);
				return active < 3
					? 0
					: Math.min(Math.floor((active - 2) / 4), Math.floor(width / 4) * (height - 2));
			}),
		);
	for (let family = 0; family < maxMovers; family++) {
		defineFn(U.items.anchor_0_a, `anchor:${family}:a`);
		defineFn(U.items.anchor_0_b, `anchor:${family}:b`);
		defineFn(U.items.move_0, `move:${family}`, [
			[
				U.items.anchor_0_a,
				roleFn(`anchor:${family}:a`),
			],
			[
				U.items.anchor_0_b,
				roleFn(`anchor:${family}:b`),
			],
		]);
		if (budget) retimeFn(`move:${family}`, 2_000);
	}
	// Each room binds its courier blueprint and ordered population before laying out cells.
	const createRoomBoardFn = (
		room: EngineBenchmarkScenario["rooms"][number],
		spaceUid: number,
		index: number,
	) => {
		const { width, height, fill, activity } = room;
		const count = Math.floor(width * height * fill);
		const targetActive = Math.floor(count * activity);
		const enabled = targetActive >= 3;
		const factories = budget
			? Math.min(10, Math.max(0, budget.productionOwners - index * 10))
			: Number(enabled);
		if (factories) {
			defineFn(
				U.items.courier_0,
				`courier:${index}`,
				[
					[
						U.space,
						spaceUid,
					],
					[
						U.items.fuel,
						itemUidFn("fuel"),
					],
				],
				height - 1,
			);
			if (budget) durationFn(`courier:${index}`, 30_000);
		}
		const initial: z.infer<typeof SpaceSchema>["board"] = [];
		const placeFn = (itemUid: number, x: number, y: number) => {
			initial.push({
				itemUid,
				x,
				y,
			});
		};
		if (budget || enabled) {
			placeFn(itemUidFn("clock"), 0, height - 1);
			if (budget) placeFn(itemUidFn("phaseOff"), 3, height - 1);
			if (factories) {
				placeFn(itemUidFn("fuel"), 1, height - 1);
				placeFn(roleFn(`courier:${index}`), 2, height - 1);
			}
			if (!budget) placeFn(itemUidFn("phaseOff"), 3, height - 1);
		}
		const movers =
			budget?.moversPerBoard ??
			(enabled
				? Math.min(Math.floor((targetActive - 2) / 4), Math.floor(width / 4) * (height - 2))
				: 0);
		const slowJobs = Math.min(2, Math.max(0, factories - 1));
		const fastOwners = budget ? budget.fastOwnersPerBoard - 1 : 0;
		let activeOwners = enabled ? targetActive - movers - 2 : 0;
		if (budget) activeOwners = targetActive - 2 - movers - factories - fastOwners;
		return createBoardFn({
			width,
			height,
			fill,
			initial,
			lanes: Array.from(
				{
					length: movers,
				},
				(_, family) => ({
					left: roleFn(`anchor:${family}:a`),
					mover: roleFn(`move:${family}`),
					right: roleFn(`anchor:${family}:b`),
				}),
			),
			factoryUids: Array.from(
				{
					length: Math.max(0, factories - 1),
				},
				(_, factory) => roleFn(factory < slowJobs ? "job:slow" : "job:fast"),
			),
			recurringUids: budget
				? [
						roleFn("pulse:1000"),
						roleFn("pulse:2000"),
						roleFn("lifetime"),
					]
				: [
						itemUidFn("job"),
						itemUidFn("pulse"),
						itemUidFn("lifetime"),
					],
			fastUid: budget ? roleFn("pulse:fast") : U.items.pulse_0,
			fastOwners,
			activeOwners,
			passiveUid: itemUidFn("passive"),
			validatePopulation: budget !== undefined,
		});
	};
	for (const [index, room] of scenario.rooms.entries()) {
		const space = spaces[index];
		const layout = createRoomBoardFn(room, space.uid, index);
		if (!layout.ok) return layout;
		space.board = layout.board;
	}
	if (diagnostic !== undefined) return invalidFn(diagnostic);
	const guide = createBoardEntranceFn(
		++nextUid,
		template.materials[0]!.uid,
		spaces.map(({ uid }) => uid),
	);
	items[guide.uid] = guide;
	const first = scenario.rooms[0];
	return {
		ok: true as const,
		config: {
			...template,
			items,
			spaces,
			meta: {
				...template.meta,
				defaultSpaceSize: budget
					? {
							width: first.width,
							height: first.height,
						}
					: {
							width: 17,
							height: 15,
						},
			},
			start: {
				...template.start,
				currentSpaceUid: spaces[scenario.current].uid,
			},
		},
	};
};
