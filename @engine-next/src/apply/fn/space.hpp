#pragma once

#include "apply/fn/retire.hpp"
#include "apply/schema/applied.hpp"

#include <optional>

namespace serakki::inline next {
    // A Space instance an effect uses: found or created, or refused.
    struct Initialized {
        Identity space = 0;
        bool created = false;
        std::optional<Failure> refusal;
    };

    // Finds the instance of a definition at an owner's address or creates it
    // with its initial Board: the Space identity, then per spawn its Item and
    // revision, then the owner's revision. A missing definition and a held
    // owner of a new instance refuse; an owner that is gone yields instance 0.
    [[nodiscard]] std::expected<Initialized, Failure> initialize_space(ApplyContext &context, Uid definition,
                                                                       Identity owner);

    // Clears a Space instance and rebuilds its Board from a definition. Holds do
    // not protect anything inside it; owned Jobs vanish without an abort.
    struct Reset {
        Retired retired;
        // The roots in Board order, then every descendant by order key.
        Uid evacuated_definition = 0;
    };
    [[nodiscard]] std::expected<Reset, Failure> reset_space(ApplyContext &context, std::uint32_t space,
                                                            std::uint32_t definition);
} // namespace serakki::inline next
