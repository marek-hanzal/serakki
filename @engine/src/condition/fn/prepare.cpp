#include "condition/fn/prepare.hpp"

#include "condition/schema/group.hpp"
#include "condition/schema/scratch.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "item/schema/definition.hpp"

#include <algorithm>
#include <cstdint>
#include <span>
#include <vector>

namespace serakki::condition {

Scratch prepare(const neon::Config &config) {
    std::uint32_t max_depth = 0;
    for (const auto &item : config.items()) {
        for (neon::DefIdx index : item.conditions) {
            max_depth = std::max(max_depth, config.condition(index).stack_depth);
        }
    }
    Scratch scratch;
    scratch.groups.reserve(max_depth);
    return scratch;
}

}
