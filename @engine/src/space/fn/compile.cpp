#include "space/fn/compile.hpp"

#include "atmosphere/fn/find.hpp"
#include "config/config.hpp"
#include "config/config_builder.hpp"
#include "definition/schema/def_ref.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/contains.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/placement.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::space {

using neon::ConfigBuilder;

namespace {

[[noreturn]] void invalid_layout(const char *message) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, message);
}

}

void compile(skb3::value::Value authored, Definition &definition, const ConfigBuilder &builder) {
    const auto width = ConfigBuilder::read_u64(authored.at("width"));
    const auto height = ConfigBuilder::read_u64(authored.at("height"));
    if (width < 1 || width > neon::kMaxBoardDim || height < 1 || height > neon::kMaxBoardDim)
        invalid_layout("Space dimensions out of bounds.");
    definition.width = static_cast<std::uint8_t>(width);
    definition.height = static_cast<std::uint8_t>(height);
    const std::uint64_t row_mask = width == 64 ? ~std::uint64_t{0} : ((std::uint64_t{1} << width) - 1);
    for (std::uint8_t y = 0; y < definition.height; ++y) definition.enabled_rows[y] = row_mask;

    if (const auto mask = authored.find("mask")) {
        if (!mask->is_array()) invalid_layout("space.mask must be array.");
        definition.disabled_mask.reserve(mask->size());
        for (const auto cell : *mask) {
            const auto x = ConfigBuilder::read_u64(cell.at("x"));
            const auto y = ConfigBuilder::read_u64(cell.at("y"));
            if (x >= definition.width || y >= definition.height) invalid_layout("Disabled mask cell out of bounds.");
            const std::uint64_t bit = std::uint64_t{1} << x;
            if ((definition.enabled_rows[y] & bit) == 0) invalid_layout("Duplicate disabled mask cell.");
            definition.enabled_rows[y] &= ~bit;
            definition.disabled_mask.push_back({x, y});
        }
    }
    for (std::uint8_t y = 0; y < definition.height; ++y) {
        for (std::uint8_t x = 0; x < definition.width; ++x) {
            if (definition.enabled_rows[y] & (std::uint64_t{1} << x)) definition.enabled_cells.push_back({x, y});
        }
    }
    if (definition.enabled_cells.empty()) invalid_layout("Space must have at least one enabled cell.");

    const serakki::uid::Uid atmosphere_uid = ConfigBuilder::read_opt_uid(authored, "atmosphereUid", true);
    if (atmosphere_uid != 0) {
        definition.atmosphere = {atmosphere_uid, atmosphere::find(builder.out.atmospheres(), atmosphere_uid)};
        if (!definition.atmosphere.found()) invalid_layout("Space Atmosphere definition is missing.");
    }

    if (const auto board = authored.find("board")) {
        if (!board->is_array()) invalid_layout("space.board must be array.");
        std::array<std::uint64_t, neon::kMaxBoardDim> occupied_rows{};
        definition.initial_board.reserve(board->size());
        for (const auto placement : *board) {
            const auto x = ConfigBuilder::read_u64(placement.at("x"));
            const auto y = ConfigBuilder::read_u64(placement.at("y"));
            const auto item = builder.ref_item(ConfigBuilder::read_uid(placement.at("itemUid")));
            if (!item.found()) invalid_layout("Initial Board Item definition is missing.");
            if (!contains(definition, x, y)) invalid_layout("Initial Board cell is outside the enabled layout.");
            const std::uint64_t bit = std::uint64_t{1} << x;
            if (occupied_rows[y] & bit) invalid_layout("Initial Board cell is occupied more than once.");
            occupied_rows[y] |= bit;
            definition.initial_board.push_back({item.idx, x, y});
        }
    }
}

}
