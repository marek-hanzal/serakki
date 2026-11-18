/** CLI emits flat .mjs entries; source tools use the adjacent TypeScript worker through tsx. */
export const NodeImageWorkerUrl = new URL(
	import.meta.url.endsWith(".mjs") ? "./imageProcessing.worker.mjs" : "./imageProcessing.node.worker.ts",
	import.meta.url,
);
