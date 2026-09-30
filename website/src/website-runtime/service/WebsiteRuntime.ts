import { Layer, ManagedRuntime } from "effect";

/** Browser execution root; demo sessions own their canonical child runtimes. */
export const WebsiteRuntime = ManagedRuntime.make(Layer.empty);
