import { createBoardEntranceFn } from "../../../engine-run/src/world/fn/createBoardEntranceFn";
// long-file: 685 lines; one Ultra benchmark workload. Coupled Item recipes, deterministic UID allocation and fixed Board population define the same stress scenario.
import { GameClock } from "~/game-time/constant/GameClock";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

const readLastUidFn = (template: GameConfigSchema.Type) => {
	let lastUid = 0;
	const pending: unknown[] = [
		template,
	];
	for (let index = 0; index < pending.length; index++) {
		const value = pending[index];
		if (value === null || typeof value !== "object") continue;
		if (Array.isArray(value)) {
			for (const child of value) pending.push(child);
			continue;
		}
		// Nested Conditions/Lines and numeric record owners share the project UID namespace.
		for (const [key, child] of Object.entries(value)) {
			const recordUid = Number(key);
			if (Number.isInteger(recordUid) && recordUid > 0 && recordUid <= 0xffff_ffff)
				lastUid = Math.max(lastUid, recordUid);
			if (key === "uid" && typeof child === "number") lastUid = Math.max(lastUid, child);
			pending.push(child);
		}
	}
	return lastUid;
};

/** One explicit authored stress world; ordinary benchmark blueprints keep their existing budgets. */
export const createUltraEngineBenchmarkConfigFn = (
	template: GameConfigSchema.Type,
	scenario: EngineBenchmarkScenario,
):
	| {
			ok: true;
			config: GameConfigSchema.Type;
	  }
	| {
			ok: false;
			diagnostic: string;
	  } => {
	if (
		scenario.rooms.length !== 64 ||
		!Number.isInteger(scenario.current) ||
		scenario.current < 0 ||
		scenario.current >= 64 ||
		scenario.rooms.some(
			(room) =>
				room.width !== 17 ||
				room.height !== 17 ||
				Math.round(room.width * room.height * room.fill) !== 246 ||
				room.activity !== 1,
		)
	)
		return {
			ok: false,
			diagnostic: "Ultra needs 64 active 17×17 Boards with 246 Items each",
		};
	const U = EngineBenchmarkUids;
	const artwork = template.items[U.items.pulse_0]?.artwork;
	const blueprint = template.spaces[0];
	if (!artwork || !blueprint)
		return {
			ok: false,
			diagnostic: "Ultra needs the benchmark artwork and Space blueprint",
		};
	if (
		[
			U.counters.hits,
			U.counters.gate,
			U.counters.energy,
			U.counters.contacts,
		].some((uid) => !template.counters.some((counter) => counter.uid === uid)) ||
		[
			U.groups.active,
			U.groups.delivery,
		].some((uid) => !template.groups.some((group) => group.uid === uid)) ||
		[
			U.atmospheres.a,
			U.atmospheres.b,
		].some((uid) => !template.atmospheres.some((atmosphere) => atmosphere.uid === uid))
	)
		return {
			ok: false,
			diagnostic: "Ultra needs the shared Counter, Group and Atmosphere catalogs",
		};

	let nextUid = readLastUidFn(template);
	const uidFn = () => ++nextUid;
	const a = uidFn(),
		b = uidFn(),
		c = uidFn();
	const counterFn = (counterUid: number, delta: number) => ({
		type: "counter",
		counterUid,
		delta,
	});
	const contactFn = () => ({
		type: "sequence",
		outcome: [
			counterFn(U.counters.contacts, 1),
			counterFn(U.counters.energy, -1),
			counterFn(U.counters.energy, 1),
		],
	});
	const boardRangeFn = () =>
		({
			type: "range",
			query: {
				selector: {
					type: "group",
					groupUid: U.groups.active,
				},
				distance: "any",
			},
			min: 200,
			max: 270,
			not: false,
		}) satisfies ConditionSchema.Node;
	const items: Record<number, ItemSchema.Type> = {};
	for (const role of [
		{
			name: "a",
			uid: a,
			target: b,
			replacement: b,
			production: true,
		},
		{
			name: "b",
			uid: b,
			target: c,
			replacement: a,
			production: true,
		},
		{
			name: "c",
			uid: c,
			target: a,
			replacement: c,
			production: false,
		},
	]) {
		const running = uidFn(),
			anyPattern = uidFn(),
			typedPattern = uidFn();
		const conditions = [
			{
				uid: running,
				title: "Counter and populated Board",
				root: {
					type: "group",
					uid: uidFn(),
					title: "Live work",
					operator: "and",
					children: [
						{
							type: "has-counter",
							counterUid: U.counters.energy,
						},
						{
							type: "counter",
							counterUid: U.counters.gate,
							min: 1,
						},
						boardRangeFn(),
					],
				},
			},
			...[
				false,
				true,
			].map((typed) => ({
				uid: typed ? typedPattern : anyPattern,
				title: typed ? "Typed neighbor" : "Any neighbor",
				root: {
					type: "group",
					uid: uidFn(),
					title: "Local query and Pattern",
					operator: "and",
					children: [
						{
							type: "has-counter",
							counterUid: U.counters.hits,
						},
						boardRangeFn(),
						{
							type: "pattern",
							cells: [
								{
									dx: typed ? -1 : 1,
									dy: 0,
									expect: typed
										? {
												type: "item",
												itemUid: role.target,
											}
										: {
												type: "any",
											},
								},
							],
						},
					],
				},
			})),
		];
		const freeLine = uidFn(),
			materialLine = uidFn();
		const groupFn = (
			operator: "and" | "or",
			children: ConditionSchema.Node[],
		): ConditionSchema.Group => ({
			type: "group",
			uid: uidFn(),
			title: "Condition stress",
			operator,
			children,
		});
		const pass = {
			type: "counter",
			counterUid: U.counters.gate,
			min: 1,
			minInclusive: true,
			maxInclusive: true,
			not: false,
		} satisfies ConditionSchema.Node;
		const fail = {
			type: "counter",
			counterUid: U.counters.gate,
			max: 0,
			minInclusive: true,
			maxInclusive: true,
			not: false,
		} satisfies ConditionSchema.Node;
		const absentRange = {
			...boardRangeFn(),
			min: 300,
			max: 400,
		};
		const neighbor = {
			type: "pattern",
			not: false,
			cells: [
				{
					dx: 1,
					dy: 0,
					expect: {
						type: "any",
					},
				},
			],
		} satisfies ConditionSchema.Node;
		// Independent empty plans evaluate gates without disabling the ordinary workload.
		const stressConditions = scenario.conditionStress
			? [
					{
						title: "Full AND",
						root: groupFn("and", [
							groupFn("or", [
								fail,
								pass,
							]),
							boardRangeFn(),
							neighbor,
						]),
					},
					{
						title: "Short AND",
						root: groupFn("and", [
							fail,
							boardRangeFn(),
							neighbor,
						]),
					},
					{
						title: "Full OR",
						root: groupFn("or", [
							fail,
							groupFn("and", [
								pass,
								fail,
							]),
							absentRange,
							pass,
						]),
					},
					{
						title: "Short OR",
						root: groupFn("or", [
							pass,
							boardRangeFn(),
							neighbor,
						]),
					},
				].map((condition) => ({
					uid: uidFn(),
					...condition,
				}))
			: [];
		const parsed = ItemSchema.safeParse({
			uid: role.uid,
			title: `ultra:${role.name}`,
			ui: role.production ? "production" : "detail",
			trigger: "open",
			artwork: {
				scale: artwork.scale,
				materialUid: artwork.materialUid,
			},
			groups: role.production
				? [
						U.groups.active,
					]
				: [
						U.groups.active,
						U.groups.delivery,
					],
			counters: [
				{
					uid: U.counters.hits,
					initial: 0,
					min: 0,
				},
				{
					uid: U.counters.gate,
					initial: 1,
					min: 0,
					max: 1,
				},
				{
					uid: U.counters.energy,
					initial: 5,
					min: 0,
					max: 10,
				},
				{
					uid: U.counters.contacts,
					initial: 0,
					min: 0,
				},
			],
			conditions: [
				...conditions,
				...stressConditions,
			],
			interval: [
				// A due lifecycle retires this exact owner before its later Order can start work.
				{
					uid: uidFn(),
					intervalMs: 3_000,
					type: "roll-set",
					sets: [
						{
							type: "sequence",
							weight: 1,
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: role.uid,
									quantity: {
										min: 1,
										max: 1,
									},
								},
								{
									type: "remove",
								},
							],
						},
						{
							type: "sequence",
							weight: 1,
							outcome: [
								{
									type: "replace",
									itemUid: role.replacement,
								},
							],
						},
					],
				},
				{
					uid: uidFn(),
					intervalMs: 100,
					type: "sequence",
					outcome: [
						counterFn(U.counters.hits, 1),
						counterFn(U.counters.energy, -1),
						counterFn(U.counters.energy, 1),
					],
				},
				{
					uid: uidFn(),
					intervalMs: 200,
					type: "sequence",
					outcome: [
						{
							type: "move",
						},
					],
				},
				{
					uid: uidFn(),
					intervalMs: 300,
					type: "sequence",
					outcome: [
						{
							type: "move",
							target: {
								type: "item",
								itemUid: role.target,
							},
						},
					],
				},
				{
					uid: uidFn(),
					intervalMs: 400,
					type: "sequence",
					outcome: [
						{
							...counterFn(U.counters.hits, 1),
							available: anyPattern,
						},
						{
							...counterFn(U.counters.contacts, 1),
							available: typedPattern,
						},
					],
				},
				...(role.production
					? [
							{
								uid: uidFn(),
								intervalMs: 500,
								type: "roll-set",
								sets: [
									{
										type: "sequence",
										weight: 99,
										outcome: [
											{
												type: "order",
												target: {
													type: "self",
												},
												productionUid: freeLine,
											},
										],
									},
									{
										type: "sequence",
										weight: 1,
										outcome: [
											{
												type: "order",
												target: {
													type: "self",
												},
												productionUid: materialLine,
											},
										],
									},
								],
							},
						]
					: []),
				// Independent one-in-10,000 transitions keep sampled pulses sparse.
				...[
					{
						hour: 12,
						atmosphereUid: U.atmospheres.a,
					},
					{
						hour: 15,
						atmosphereUid: U.atmospheres.b,
					},
				].map(({ hour, atmosphereUid }) => ({
					uid: uidFn(),
					intervalMs: 1_000,
					type: "roll-set",
					sets: [
						{
							type: "sequence",
							weight: 99,
							outcome: [],
						},
						{
							type: "roll",
							weight: 1,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "time",
											timeOfDayMs: hour * GameClock.HourMs,
										},
										{
											type: "atmosphere",
											atmosphereUid,
											durationMs: 0,
										},
									],
								},
							],
						},
					],
				})),
				...stressConditions.map((condition) => ({
					uid: uidFn(),
					intervalMs: 100,
					available: condition.uid,
					type: "sequence",
					outcome: [],
				})),
			],
			interactions: [
				...(role.uid === a
					? [
							{
								uid: uidFn(),
								on: "apply",
								selector: {
									type: "item",
									itemUid: b,
								},
								dragged: contactFn(),
								receiver: contactFn(),
							},
						]
					: []),
				{
					uid: uidFn(),
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: contactFn(),
					receiver: contactFn(),
				},
			],
			...(role.production
				? {
						production: {
							lines: [
								{
									uid: freeLine,
									title: "Recurring work",
									input: [],
									available: running,
									runWhile: running,
									runtimeMs: 700,
									outcome: {
										type: "sequence",
										outcome: [
											counterFn(U.counters.hits, 1),
										],
									},
								},
								{
									uid: materialLine,
									title: "Consume and restore one resource worker",
									input: [
										{
											type: "materials",
											quantity: 1,
											query: {
												selector: {
													type: "item",
													itemUid: c,
												},
												distance: "any",
											},
										},
									],
									available: running,
									runWhile: running,
									runtimeMs: 100,
									// The paid C is absent until this next-Tick completion, not permanently lost.
									outcome: {
										type: "sequence",
										outcome: [
											{
												type: "item",
												subject: "item",
												itemUid: c,
												quantity: {
													min: 1,
													max: 1,
												},
											},
											counterFn(U.counters.hits, 1),
										],
									},
								},
							],
						},
					}
				: {}),
		});
		if (!parsed.success)
			return {
				ok: false,
				diagnostic: parsed.error.message,
			};
		items[role.uid] = parsed.data;
	}
	const spaces = scenario.rooms.map((_, index) => {
		let workers = 0;
		return {
			...blueprint,
			uid: uidFn(),
			title: `Ultra Board ${index + 1}`,
			width: 17,
			height: 17,
			mask: [],
			atmosphereUid: U.atmospheres.a,
			board: Array.from(
				{
					length: 246,
				},
				(_, ordinal) => {
					const cell = (ordinal * 73) % 289;
					const resource = ordinal < 240 && ordinal % 15 === 0;
					let itemUid = c;
					if (!resource) {
						itemUid = workers % 2 === 0 ? a : b;
						workers++;
					}
					return {
						itemUid,
						x: cell % 17,
						y: Math.floor(cell / 17),
					};
				},
			),
		};
	});
	const current = spaces[scenario.current];
	if (!current)
		return {
			ok: false,
			diagnostic: "Ultra current Board is missing",
		};
	const guide = createBoardEntranceFn(
		uidFn(),
		template.materials[0]!.uid,
		spaces.map(({ uid }) => uid),
	);
	items[guide.uid] = guide;
	const parsed = GameConfigSchema.safeParse({
		...template,
		items,
		spaces,
		meta: {
			...template.meta,
			id: scenario.name,
			title: "Engine Ultra64",
			defaultSpaceSize: {
				width: 17,
				height: 17,
			},
		},
		start: {
			...template.start,
			currentSpaceUid: current.uid,
		},
	});
	return parsed.success
		? {
				ok: true,
				config: parsed.data,
			}
		: {
				ok: false,
				diagnostic: parsed.error.message,
			};
};
