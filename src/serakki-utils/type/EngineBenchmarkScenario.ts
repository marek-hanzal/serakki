export interface EngineBenchmarkScenario {
	readonly name: string;
	readonly description: string;
	readonly current: number;
	readonly collidingHubs?: boolean;
	readonly rooms: readonly {
		readonly uid?: string;
		readonly width: number;
		readonly height: number;
		readonly fill: number;
		readonly activity: number;
	}[];
}
