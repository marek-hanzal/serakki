export interface EngineBenchmarkScenario {
	readonly name: string;
	readonly description: string;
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
