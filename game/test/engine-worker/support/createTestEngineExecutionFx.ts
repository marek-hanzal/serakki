import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";

/** Product protocol scenarios execute the actual C++ core, never a test simulation. */
export const createTestEngineExecutionFx = createEngineWorkerExecutionFx(loadTestEngineBindingFx());
