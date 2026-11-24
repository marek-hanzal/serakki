#include "condition/fn/write.hpp"

#include "condition/schema/result.hpp"
#include "condition/schema/rule_index.hpp"
#include "condition/schema/witness.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <stdexcept>

namespace serakki::condition::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const serakki::condition::Result &gate) {
        if (!gate.condition_uid || gate.witness.rule_index == kNoRule) {
            throw std::logic_error("Failed Condition lost its witness.");
        }
        wire::writer::varint(writer, gate.condition_uid);
        wire::writer::varint(writer, gate.witness.rule_index);
        const std::uint8_t flags =
            static_cast<std::uint8_t>((gate.has_hint ? 1U : 0U) | (gate.witness.group_uid ? 2U : 0U));
        wire::writer::u8(writer, flags);
        if (gate.witness.group_uid) {
            wire::writer::varint(writer, gate.witness.group_uid);
        }
    }

} // namespace serakki::condition::skb3
