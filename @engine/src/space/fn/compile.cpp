#include "space/fn/compile.hpp"

#include "atmosphere/fn/find.hpp"
#include "board/constant/max_dimension.hpp"
#include "board/schema/rows.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item/fn/find.hpp"
#include "location/schema/location.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/contains.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/placement.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <cstdint>
#include <limits>
#include <optional>
#include <string>
#include <vector>

namespace serakki::space {

    namespace value = skb3::value;

    namespace {

        [[noreturn]] void invalid_layout(const char *message) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, message);
        }

    } // namespace

    void compile(
        skb3::value::Value authored,
        Definition &definition,
        const item::Catalog &items,
        const atmosphere::Catalog &atmospheres
    ) {
        const auto [uid, authored_width, authored_height, authored_mask, authored_atmosphere, authored_board] =
            value::tuple<6>(authored);
        const auto width = value::unsigned_integer(authored_width);
        const auto height = value::unsigned_integer(authored_height);
        if (width < 1 || width > serakki::board::kMaxDimension || height < 1 ||
            height > serakki::board::kMaxDimension) {
            invalid_layout("Space dimensions out of bounds.");
        }
        definition.width = static_cast<std::uint8_t>(width);
        definition.height = static_cast<std::uint8_t>(height);
        /*
         * A full-width row sets every bit. Shifting by the mask's own width
         * cannot express that case.
         */
        const std::uint64_t row_mask =
            width == std::numeric_limits<std::uint64_t>::digits ? ~std::uint64_t{0} : (std::uint64_t{1} << width) - 1;
        for (std::uint8_t y = 0; y < definition.height; ++y) {
            definition.enabled_rows[y] = row_mask;
        }

        if (const auto mask = value::optional(authored_mask)) {
            if (!value::is_array(*mask)) {
                invalid_layout("space.mask must be array.");
            }
            definition.disabled_mask.reserve(value::size(*mask));
            for (const auto cell : *mask) {
                const auto [cell_x, cell_y] = value::tuple<2>(cell);
                const auto x = value::unsigned_integer(cell_x);
                const auto y = value::unsigned_integer(cell_y);
                if (x >= definition.width || y >= definition.height) {
                    invalid_layout("Disabled mask cell out of bounds.");
                }
                const std::uint64_t bit = std::uint64_t{1} << x;
                if ((definition.enabled_rows[y] & bit) == 0) {
                    invalid_layout("Duplicate disabled mask cell.");
                }
                definition.enabled_rows[y] &= ~bit;
                definition.disabled_mask.push_back({x, y});
            }
        }
        for (std::uint8_t y = 0; y < definition.height; ++y) {
            for (std::uint8_t x = 0; x < definition.width; ++x) {
                if (definition.enabled_rows[y] & (std::uint64_t{1} << x)) {
                    definition.enabled_cells.push_back({x, y});
                }
            }
        }
        if (definition.enabled_cells.empty()) {
            invalid_layout("Space must have at least one enabled cell.");
        }

        const serakki::uid::Uid atmosphere_uid = uid::read_optional(authored_atmosphere, true);
        if (atmosphere_uid != 0) {
            definition.atmosphere = {atmosphere_uid, atmosphere::find(atmospheres, atmosphere_uid)};
            if (!definition::found(definition.atmosphere)) {
                invalid_layout("Space Atmosphere definition is missing.");
            }
        }

        if (const auto board = value::optional(authored_board)) {
            if (!value::is_array(*board)) {
                invalid_layout("space.board must be array.");
            }
            serakki::board::Rows occupied_rows{};
            definition.initial_board.reserve(value::size(*board));
            for (const auto placement : *board) {
                const auto [cell_x, cell_y, item_uid] = value::tuple<3>(placement);
                const auto x = value::unsigned_integer(cell_x);
                const auto y = value::unsigned_integer(cell_y);
                const auto item_index = item::find(items, uid::read(item_uid));
                if (item_index == definition::kNoIndex) {
                    invalid_layout("Initial Board Item definition is missing.");
                }
                if (!contains(definition, x, y)) {
                    invalid_layout("Initial Board cell is outside the enabled layout.");
                }
                const std::uint64_t bit = std::uint64_t{1} << x;
                if (occupied_rows[y] & bit) {
                    invalid_layout("Initial Board cell is occupied more than once.");
                }
                occupied_rows[y] |= bit;
                definition.initial_board.push_back({item_index, x, y});
            }
        }
    }

} // namespace serakki::space
