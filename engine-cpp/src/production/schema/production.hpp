#pragma once

#include "outcome/schema/outcome_program.hpp"

#include <algorithm>

namespace serakki {

struct MaterialInput {
    ItemQuery query;
    std::uint64_t quantity{};
};
struct ProductionLine {
    explicit ProductionLine(std::pmr::memory_resource *memory) : input(memory), outcome(memory) {}
    Symbol uid;
    std::pmr::vector<MaterialInput> input;
    std::uint64_t runtime_ms{};
    Symbol available, run_while, visible;
    OutcomeProgram outcome;
};
struct Production {
    explicit Production(std::pmr::memory_resource *memory) : lines(memory) {}
    std::pmr::vector<ProductionLine> lines;
    [[nodiscard]] const ProductionLine *line(Symbol uid) const noexcept {
        const auto found = std::ranges::find(lines, uid, &ProductionLine::uid);
        return found == lines.end() ? nullptr : &*found;
    }
};

enum class ItemUi : std::uint8_t { detail, action, production };
enum class ItemTrigger : std::uint8_t { open, action };

} // namespace serakki
