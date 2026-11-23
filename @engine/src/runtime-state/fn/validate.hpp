#pragma once

namespace serakki::config {
struct Config;
}

namespace serakki::runtime::state {
struct State;

/*
 * Checks saved or captured gameplay state against its compiled Config.
 * Checkpoint decoding uses this to reject invalid references and values
 * before the state is used to restore a Runtime.
 */
void validate(const State &state, const serakki::config::Config &config);

}
