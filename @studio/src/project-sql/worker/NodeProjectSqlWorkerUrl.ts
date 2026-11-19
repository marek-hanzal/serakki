/** Electron emits flat .mjs entries; source execution uses the adjacent TypeScript worker. */
export const NodeProjectSqlWorkerUrl = new URL(
	import.meta.url.endsWith(".mjs") ? "./projectSql.worker.mjs" : "./projectSql.node.worker.ts",
	import.meta.url,
);
