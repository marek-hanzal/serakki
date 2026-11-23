#include "skb3-witness/fn/write.hpp"

#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "kernel/types.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <stdexcept>

namespace serakki::skb3::witness {

void write(Writer &writer, const serakki::condition::Result &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == neon::kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    writer::varint(writer, gate.condition_uid);
    writer::varint(writer, gate.witness.rule_index);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (gate.has_hint ? 1U : 0U) | (gate.witness.group_uid ? 2U : 0U)
    );
    writer::u8(writer, flags);
    if (gate.witness.group_uid) writer::varint(writer, gate.witness.group_uid);
}

}
