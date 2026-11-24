#include "error/fn/write.hpp"

#include "contact/fn/write.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_ref.hpp"
#include "session-state/fn/write.hpp"
#include "session-state/schema/issue.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <string>
#include <type_traits>
#include <vector>

namespace serakki::contact {
    struct Refusal;
}

namespace serakki::error::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const serakki::error::Failure &failure) {
        const auto code = static_cast<std::uint32_t>(failure.code);
        if (const auto *references = std::get_if<std::vector<FailureRef>>(&failure.payload);
            references && !references->empty()) {
            wire::writer::u8(writer, 1);
            wire::writer::varint(writer, code);
            wire::writer::varint(writer, references->size());
            for (const auto &reference : *references) {
                wire::writer::u8(writer, static_cast<std::uint8_t>(reference.field));
                std::visit(
                    [&](const auto &value) {
                        using ReferenceValue = std::decay_t<decltype(value)>;
                        if constexpr (std::is_same_v<ReferenceValue, SingleJobRef>) {
                            wire::writer::varint(writer, value.id);
                        } else if constexpr (std::is_same_v<ReferenceValue, std::string>) {
                            wire::writer::text(writer, value);
                        } else {
                            wire::writer::varint(writer, value);
                        }
                    },
                    reference.value
                );
            }
        } else if (const auto *interaction = std::get_if<contact::Refusal>(&failure.payload)) {
            wire::writer::u8(writer, 2);
            wire::writer::varint(writer, code);
            contact::skb3::write(writer, *interaction);
        } else if (const auto *issues = std::get_if<std::vector<session::state::Issue>>(&failure.payload)) {
            wire::writer::u8(writer, 3);
            wire::writer::varint(writer, code);
            wire::writer::varint(writer, issues->size());
            for (const auto &issue : *issues) {
                session::state::skb3::write(writer, issue);
            }
        } else {
            wire::writer::u8(writer, 0);
            wire::writer::varint(writer, code);
        }
    }

} // namespace serakki::error::skb3
