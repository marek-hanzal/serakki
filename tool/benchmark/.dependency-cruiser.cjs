/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "no-cycles",
			severity: "error",
			from: {},
			to: {
				circular: true,
			},
		},
		{
			name: "no-unresolved",
			severity: "error",
			from: {},
			to: {
				couldNotResolve: true,
			},
		},
		{
			name: "declared-packages",
			severity: "error",
			from: {
				path: "^src/",
			},
			to: {
				dependencyTypes: [
					"npm-no-pkg",
					"npm-unknown",
				],
			},
		},
		{
			name: "no-orphans",
			severity: "error",
			from: {
				path: "^src/",
				orphan: true,
				pathNot: "^src/(runner|kernel)[.]ts$",
			},
			to: {},
		},
	],
	options: {
		doNotFollow: {
			path: "node_modules|^[.][.]/[.][.]/@game/",
		},
		tsPreCompilationDeps: true,
		enhancedResolveOptions: {
			exportsFields: [
				"exports",
			],
			conditionNames: [
				"import",
				"node",
				"default",
				"types",
			],
		},
		tsConfig: {
			fileName: "tsconfig.json",
		},
	},
};
