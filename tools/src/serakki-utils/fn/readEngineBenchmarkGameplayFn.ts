import { EngineBenchmarkUids } from "~tools/serakki-utils/constant/EngineBenchmarkUids";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { EngineBenchmarkInputSchema } from "~tools/serakki-utils/schema/EngineBenchmarkInputSchema";
import type { EngineBenchmarkResultSchema } from "~tools/serakki-utils/schema/EngineBenchmarkResultSchema";

// These authored role groups survive blueprint UID rebinding. Courier Production
// owners have no Move timer and therefore never count toward the being budget.
const moverGroup = EngineBenchmarkUids.groups.moves;
const courierGroup = EngineBenchmarkUids.groups.delivery;

/** Check the declared profile at the settled population, not at target arithmetic. */
const validateGameplayPopulationFn = ({
	requested,
	actual,
}: NonNullable<EngineBenchmarkResultSchema.Type["gameplay"]>) => {
	const diagnostics: string[] = [];
	for (const board of actual.boards) {
		if (
			board.movers > requested.moversPerBoard ||
			board.fastOwners > requested.fastOwnersPerBoard ||
			board.productionOwners > 10
		)
			diagnostics.push(`Gameplay owner budget exceeded on ${board.spaceUid}`);
		if (board.courierOwners !== Number(board.productionOwners > 0))
			diagnostics.push(
				`Gameplay factory Board needs one real fuel courier: ${board.spaceUid}`,
			);
	}
	if (
		actual.productionOwners !== requested.productionOwners ||
		actual.jobs !== actual.productionOwners ||
		actual.factoryBoards !== Math.ceil(actual.productionOwners / 10)
	)
		diagnostics.push("Gameplay paid setup did not realize its clustered production budget");
	for (const period of [
		100,
		200,
		1_000,
		2_000,
		15_000,
		20_000,
	])
		if (!actual.intervalOwnersByMs[period])
			diagnostics.push(`Gameplay cadence is unused: ${period} ms`);
	for (const duration of [
		30_000,
		120_000,
	])
		if (!actual.productionOwnersByMs[duration] || !actual.jobsByMs[duration])
			diagnostics.push(`Gameplay paid Jobs are missing the ${duration} ms cohort`);
	return diagnostics;
};

/** Report the settled population after paid setup, independently of requested ratios. */
export const readEngineBenchmarkGameplayFn = ({
	state,
	spaces,
	itemById,
	requested,
}: {
	readonly state: StateSchema.Type;
	readonly spaces: GameConfigSchema.Type["spaces"];
	readonly itemById: GameConfig["itemById"];
	readonly requested: NonNullable<EngineBenchmarkInputSchema.Type["gameplay"]>;
}): {
	readonly gameplay: NonNullable<EngineBenchmarkResultSchema.Type["gameplay"]>;
	readonly diagnostics: readonly string[];
} => {
	const diagnostics: string[] = [];
	const definitions = new Map(
		spaces.map((space) => [
			space.uid,
			space,
		]),
	);
	const boards = new Map<
		number,
		NonNullable<EngineBenchmarkResultSchema.Type["gameplay"]>["actual"]["boards"][number]
	>();
	for (const { id: instanceId, activeDef: spaceUid } of state.spaces) {
		const definition = definitions.get(spaceUid);
		if (!definition) {
			diagnostics.push(`Benchmark population names unknown Space: ${spaceUid}`);
			continue;
		}
		boards.set(instanceId, {
			instanceId,
			spaceUid,
			width: definition.width,
			height: definition.height,
			usableCells: definition.width * definition.height - definition.mask.length,
			items: 0,
			activeOwners: 0,
			movers: 0,
			fastOwners: 0,
			productionOwners: 0,
			courierOwners: 0,
			fill: 0,
			activity: 0,
		});
	}
	const intervalOwnersByMs: Record<string, number> = {};
	const productionOwnersByMs: Record<string, number> = {};
	const jobsByMs: Record<string, number> = {};
	for (const { itemUid, location } of state.items) {
		const item = itemById.get(itemUid);
		if (item === undefined) {
			diagnostics.push("Benchmark Item references an unknown definition");
			continue;
		}
		const board = boards.get(location.space);
		if (!board) {
			diagnostics.push("Benchmark Item belongs to an unreported Board");
			continue;
		}
		board.items++;
		board.activeOwners += Number(item.interval !== undefined || item.production !== undefined);
		board.movers += Number(item.groups?.includes(moverGroup) ?? false);
		board.courierOwners += Number(item.groups?.includes(courierGroup) ?? false);
		board.fastOwners += Number(
			item.interval?.some(({ intervalMs }) => intervalMs <= 200) ?? false,
		);
		board.productionOwners += Number((item.production?.lines.length ?? 0) > 0);
		for (const period of new Set(item.interval?.map(({ intervalMs }) => intervalMs)))
			intervalOwnersByMs[period] = (intervalOwnersByMs[period] ?? 0) + 1;
		for (const duration of new Set(item.production?.lines.map(({ runtimeMs }) => runtimeMs)))
			productionOwnersByMs[duration] = (productionOwnersByMs[duration] ?? 0) + 1;
		if (
			item.groups?.includes(moverGroup) &&
			item.interval?.some(({ intervalMs }) => intervalMs !== 2_000)
		)
			diagnostics.push("Gameplay beings must retain the agreed 2000 ms Move cadence");
	}
	for (const job of state.jobs) jobsByMs[job.durationMs] = (jobsByMs[job.durationMs] ?? 0) + 1;
	let items = 0,
		active = 0,
		cells = 0,
		movers = 0,
		fastOwners = 0,
		productionOwners = 0,
		courierOwners = 0,
		factoryBoards = 0;
	for (const board of boards.values()) {
		board.fill = board.usableCells === 0 ? 0 : board.items / board.usableCells;
		board.activity = board.items === 0 ? 0 : board.activeOwners / board.items;
		items += board.items;
		active += board.activeOwners;
		cells += board.usableCells;
		movers += board.movers;
		fastOwners += board.fastOwners;
		productionOwners += board.productionOwners;
		courierOwners += board.courierOwners;
		factoryBoards += Number(board.productionOwners > 0);
	}
	const gameplay: NonNullable<EngineBenchmarkResultSchema.Type["gameplay"]> = {
		requested,
		actual: {
			fill: cells === 0 ? 0 : items / cells,
			activity: items === 0 ? 0 : active / items,
			movers,
			fastOwners,
			productionOwners,
			courierOwners,
			factoryBoards,
			jobs: state.jobs.length,
			intervalOwnersByMs,
			productionOwnersByMs,
			jobsByMs,
			boards: [
				...boards.values(),
			],
		},
	};
	return {
		gameplay,
		diagnostics: [
			...diagnostics,
			...validateGameplayPopulationFn(gameplay),
		],
	};
};
