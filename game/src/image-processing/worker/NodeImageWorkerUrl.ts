/** The Node build emits this entry as an ESM worker and replaces only this URL bridge. */
export const NodeImageWorkerUrl = new URL("./imageProcessing.node.worker.ts", import.meta.url);
