/**
 * Closed grammar exception: only the URL of the adjacent emitted `.mjs` entry of `image.worker.ts`.
 * The CLI and Studio Electron Vite configs each emit that worker beside their flat chunks without a
 * custom plugin; `withNodeImageProcessingFx` owns spawn and termination, so no worker helpers belong here.
 */
export const NodeImageWorkerUrl = new URL("./imageProcessing.worker.mjs", import.meta.url);
