#pragma once

#include "game_runtime/service/runtime_draft.hpp"

namespace serakki {
class GameConfig;
void transition_atmosphere(RuntimeDraft &draft, const IdentityText &space, Symbol atmosphere_uid,
                           double duration, const GameConfig &config);
// Only instances already initialized at step start earn this quantum, including
// transitions installed during this step. Newborn rooms wait until the next step.
void advance_atmospheres(RuntimeDraft &draft, const RuntimeState &step_start);
} // namespace serakki
