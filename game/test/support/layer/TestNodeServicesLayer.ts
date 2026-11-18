import * as NodeServices from "@effect/platform-node/NodeServices";
import { Layer } from "effect";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";

/** Node product scenarios retain their real host services and the canonical C++ validator. */
export const TestNodeServicesLayer = Layer.merge(NodeServices.layer, TestEngineImageLayer);
