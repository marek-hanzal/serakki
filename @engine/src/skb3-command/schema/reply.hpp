#pragma once

#include "command-result/schema/result.hpp"

#include <cstdint>
#include <span>

namespace neon {
class Failure;
}

namespace serakki::record {
struct Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::skb3::command {

/*
 * Borrows the settled command for one synchronous write. A failure takes
 * the result branch after the selected Records have been emitted.
 * Runtime and Records provide the live and captured Items referenced
 * by the successful result.
 */
struct Reply {
    std::uint64_t operation;
    std::uint64_t sequence;
    const serakki::runtime::Runtime &runtime;
    const serakki::record::Records &records;
    std::span<const std::uint32_t> published;
    const serakki::command::result::CommandResult &result;
    const neon::Failure *failure;
};

}
