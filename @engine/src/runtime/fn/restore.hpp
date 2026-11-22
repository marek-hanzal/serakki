#pragma once

namespace serakki::runtime {
class Runtime;
}

namespace serakki::world::state {
struct WorldState;
}

namespace serakki::runtime {

/*
 * Restores a fresh World from state validated against its compiled Config.
 * Space layouts must exist before Items can occupy them, and Job owners
 * must exist before their remaining work can be scheduled. Restoring the
 * World also reinstalls Atmosphere overrides and arms the Interval timers
 * so the Session can resume simulation from the checkpoint.
 */
void restore(Runtime &runtime, const serakki::world::state::WorldState &world_state);

}
