#pragma once

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::state {
struct State;

/*
 * Captures the Runtime's gameplay values in an independent snapshot.
 * Interaction holds are included so inspection can check the complete
 * live state against the compiled Config.
 */
[[nodiscard]] State capture(const Runtime &runtime);

}
