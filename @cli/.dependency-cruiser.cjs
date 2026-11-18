/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{ name: "no-circular", severity: "error", from: {}, to: { circular: true } },
		{ name: "not-to-unresolvable", severity: "error", from: {}, to: { couldNotResolve: true } },
		{
			name: "cli-does-not-import-build-or-desktop-code",
			severity: "error",
			from: { path: "^src/" },
			to: { path: "^[.][.]/(?:@web/|tools/|@game/(?:main/|preload/|utility/|builder/|src/application-build/))" },
		},
		{
			name: "cli-tests-own-their-fixtures",
			severity: "error",
			from: { path: "^test/" },
			to: { path: "^[.][.]/@game/test/" },
		},
		{
			name: "production-does-not-import-tests",
			severity: "error",
			from: { path: "^src/" },
			to: { path: "(?:^|/)test/|[.]test[.]tsx?$" },
		},
		{
			name: "production-does-not-import-dev-dependencies",
			severity: "error",
			from: { path: "^src/" },
			to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: ["type-only"] },
		},
	],
	options: {
		doNotFollow: { path: "node_modules" },
		tsPreCompilationDeps: true,
		tsConfig: { fileName: "tsconfig.json" },
		enhancedResolveOptions: {
			exportsFields: ["exports"],
			conditionNames: ["import", "node", "default", "types"],
			mainFields: ["module", "main", "types"],
		},
	},
};
