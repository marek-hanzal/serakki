#include "skb3-witness/fn/write.hpp"
#include "skb3/service/writer.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"

#include <cstdint>
#include <stdexcept>

namespace serakki::skb3::witness {

void write(Writer &writer, const neon::ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == neon::kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    writer.varint(gate.condition_uid);
    writer.varint(gate.witness.rule_index);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (gate.has_hint ? 1U : 0U) | (gate.witness.group_uid ? 2U : 0U)
    );
    writer.u8(flags);
    if (gate.witness.group_uid) writer.varint(gate.witness.group_uid);
}

}
