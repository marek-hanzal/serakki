#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/config.hpp"
#include "random/service/random_service.hpp"

#include <memory>
#include <variant>

namespace serakki::skb3::construct {

/*
 * Admitted inputs consumed by Session creation. The Config is compiled
 * while the tagged document is alive. The initial alternative determines
 * whether Session starts with a fresh seed or restores all saved state.
 */
struct Request {
    std::unique_ptr<neon::Config> config;
    std::variant<serakki::random::RandomService::Words, serakki::checkpoint::Checkpoint> initial;
    bool simple_mode;
};

}
