#pragma once

namespace serakki {

class GameConfig;
struct RuntimeState;
struct DecodedState;

// A direct check admits every invariant. Only the Runtime's successful validation
// owner may later reuse predecessor proofs; indexes alone never prove validity.
void assert_valid(const RuntimeState &state, const GameConfig &config);
// The ingress form retains original wide coordinates and unknown definition
// names until the same validation policy succeeds, before runtime compaction.
void assert_valid(const DecodedState &state, const GameConfig &config);

} // namespace serakki
