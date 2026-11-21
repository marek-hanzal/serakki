export interface EngineBenchmarkScenario {
	readonly name: string;
	/** Bump when the scenario's gameplay workload or timing method changes. */
	readonly version: number;
	readonly current: number;
	readonly ultra?: true;
	readonly conditionStress?: true;
	readonly gameplay?: {
		readonly fill: number;
		readonly activity: number;
		readonly moversPerBoard: number;
		readonly fastOwnersPerBoard: number;
		readonly productionOwners: number;
	};
	readonly rooms: readonly {
		readonly uid?: number;
		readonly width: number;
		readonly height: number;
		readonly fill: number;
		readonly activity: number;
	}[];
}
