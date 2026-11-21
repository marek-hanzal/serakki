import type { z } from "zod";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

export const validateEngineBenchmarkGameplayFn = ({
	state,
	spaces,
	itemById,
	requested,
}: {
	readonly state: z.infer<typeof StateSchema>;
	readonly spaces: GameConfigSchema.Type["spaces"];
	readonly itemById: GameConfig["itemById"];
	readonly requested: NonNullable<EngineBenchmarkScenario["gameplay"]>;
}) => {
	const diagnostics: string[] = [];
	const definitions = new Set(spaces.map(({ uid }) => uid));
	const boards = new Map(
		state.spaces.map(({ id, activeDef }) => {
			if (!definitions.has(activeDef))
				diagnostics.push(`Benchmark population names unknown Space: ${activeDef}`);
			return [
				id,
				{
					spaceUid: activeDef,
					movers: 0,
					fastOwners: 0,
					productionOwners: 0,
					courierOwners: 0,
				},
			];
		}),
	);
	const intervalPeriods = new Set<number>();
	const productionDurations = new Set<number>();
	for (const { itemUid, location } of state.items) {
		const item = itemById.get(itemUid);
		if (item === undefined) {
			diagnostics.push("Benchmark Item references an unknown definition");
			continue;
		}
		const board = boards.get(location.space);
		if (!board) {
			diagnostics.push("Benchmark Item belongs to an unknown Board");
			continue;
		}
		const moves = item.groups?.includes(EngineBenchmarkUids.groups.moves) ?? false;
		board.movers += Number(moves);
		board.courierOwners += Number(
			item.groups?.includes(EngineBenchmarkUids.groups.delivery) ?? false,
		);
		board.fastOwners += Number(item.interval?.some(({ intervalMs }) => intervalMs <= 200) ?? false);
		board.productionOwners += Number((item.production?.lines.length ?? 0) > 0);
		for (const { intervalMs } of item.interval ?? []) {
			intervalPeriods.add(intervalMs);
			if (moves && intervalMs !== 2_000)
				diagnostics.push("Gameplay beings must retain the 2000 ms Move cadence");
		}
		for (const { runtimeMs } of item.production?.lines ?? []) productionDurations.add(runtimeMs);
	}
	let productionOwners = 0;
	let factoryBoards = 0;
	for (const board of boards.values()) {
		if (
			board.movers > requested.moversPerBoard ||
			board.fastOwners > requested.fastOwnersPerBoard ||
			board.productionOwners > 10
		)
			diagnostics.push(`Gameplay owner budget exceeded on ${board.spaceUid}`);
		if (board.courierOwners !== Number(board.productionOwners > 0))
			diagnostics.push(`Gameplay factory Board needs one real fuel courier: ${board.spaceUid}`);
		productionOwners += board.productionOwners;
		factoryBoards += Number(board.productionOwners > 0);
	}
	if (
		productionOwners !== requested.productionOwners ||
		state.jobs.length !== productionOwners ||
		factoryBoards !== Math.ceil(productionOwners / 10)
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
		if (!intervalPeriods.has(period)) diagnostics.push(`Gameplay cadence is unused: ${period} ms`);
	const jobDurations = new Set(state.jobs.map(({ durationMs }) => durationMs));
	for (const duration of [
		30_000,
		120_000,
	])
		if (!productionDurations.has(duration) || !jobDurations.has(duration))
			diagnostics.push(`Gameplay paid Jobs are missing the ${duration} ms cohort`);
	return diagnostics;
};
