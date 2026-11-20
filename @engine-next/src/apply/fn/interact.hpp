#pragma once

#include "apply/schema/applied.hpp"

#include <optional>

namespace serakki::inline next {
    // The interaction rule that binds a contact and the Item definition that owns it.
    struct ContactRule {
        const config::Interaction *interaction = nullptr;
        std::uint32_t owner = 0;
    };

    // Selects a contact's rule structurally: the dragged definition's first apply
    // rule selecting the receiver, else the receiver's first receive rule
    // selecting the dragged. A faulty rule header met on the way faults.
    [[nodiscard]] std::expected<std::optional<ContactRule>, Failure> select_rule(const Config &config,
                                                                                std::uint32_t dragged,
                                                                                std::uint32_t receiver);

    // Runs a contact between a source and a target as `subjects` read them. Both
    // branches are selected before anything is written, the rule owner's branch
    // first; then the owner is revised and each branch applied whole under one
    // savepoint, which a refusal rolls back. Branch Conditions read `population`.
    [[nodiscard]] Applied interact(ApplyContext &context, const WorldRead &population, const WorldRead &subjects,
                                   Identity source, Identity target, const ContactRule &rule);
} // namespace serakki::inline next
