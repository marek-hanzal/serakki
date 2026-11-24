#include "condition/fn/prepare.hpp"

#include "condition/schema/catalog.hpp"
#include "condition/schema/group.hpp"
#include "condition/schema/program.hpp"
#include "condition/schema/scratch.hpp"
#include "config/schema/config.hpp"

#include <algorithm>
#include <cstdint>
#include <vector>

namespace serakki::condition {

    Scratch prepare(const serakki::config::Config &config) {
        std::uint32_t max_depth = 0;
        for (const auto &program : config.conditions.programs) {
            max_depth = std::max(max_depth, program.stack_depth);
        }
        Scratch scratch;
        scratch.groups.reserve(max_depth);
        return scratch;
    }

} // namespace serakki::condition
