import { ManagedRuntime } from "effect";
import { CloudLayer } from "~/application-backend/layer/CloudLayer";

export const cloudRuntime = ManagedRuntime.make(CloudLayer);
