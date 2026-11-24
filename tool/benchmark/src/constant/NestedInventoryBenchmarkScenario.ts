const pulseEveryTicks = 7;

export const NestedInventoryBenchmarkScenario = {
	name: "nested-inventories",
	version: 1,
	globalSpaces: 32,
	ownersPerGlobal: 8,
	depth: 32,
	maxInventories: 20_000,
	maxItems: 75_000,
	timeoutMs: 120_000,
	pulseEveryTicks,
	warmupTicks: 5 * pulseEveryTicks,
	steadyTicks: 20 * pulseEveryTicks,
	crate: {
		itemUid: 10,
		spaceUid: 20,
		openUid: 30,
	},
	stack: {
		itemUid: 11,
		spaceUid: 21,
		openUid: 31,
	},
	bin: {
		itemUid: 12,
		spaceUid: 22,
		openUid: 32,
	},
	tray: {
		itemUid: 13,
		spaceUid: 23,
		openUid: 33,
	},
	cargoUid: 14,
	workerUid: 15,
	discardUid: 34,
	workUid: 35,
	pulseCounterUid: 40,
	pulseIntervalUid: 41,
} as const;
