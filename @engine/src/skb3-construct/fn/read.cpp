#include "skb3-construct/fn/read.hpp"
#include "checkpoint/fn/read.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/fn/compile.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "random/fn/valid.hpp"
#include "random/schema/state.hpp"
#include "skb3-construct/schema/request.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-tree/fn/read.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3/schema/reader.hpp"

#include <cstdint>
#include <limits>
#include <memory>
#include <string>
#include <utility>
#include <variant>

namespace serakki::skb3::construct {
    namespace {

        [[noreturn]] void invalid_message(const char *reason) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, reason);
        }

    } // namespace

    Request read(std::string_view bytes) {
        using serakki::random::State;
        auto r = reader::open(bytes);
        reader::header(r, serakki::skb3::message::Kind::construct);
        tree::Tree config_tree;
        tree::read(r, config_tree);
        const bool simple = reader::boolean(r);
        const std::uint8_t init_kind = reader::u8(r);
        if (r.failed) {
            reader::require_complete(r);
        }

        if (init_kind == 0U) {
            State::Words words{};
            for (auto &word : words) {
                const auto encoded_word = reader::safe_int(r, false);
                if (encoded_word > std::numeric_limits<State::Word>::max()) {
                    invalid_message("Random word out of u32 range.");
                }
                word = static_cast<State::Word>(encoded_word);
            }
            reader::require_complete(r);
            auto compiled = std::make_unique<const config::Config>(config::compile(tree::root(config_tree)));
            if (!serakki::random::valid(words)) {
                invalid_message("Invalid Engine input.");
            }
            return {std::move(compiled), words, simple};
        }
        if (init_kind == 1U) {
            auto compiled = std::make_unique<const config::Config>(config::compile(tree::root(config_tree)));
            auto checkpoint = serakki::checkpoint::skb3::read(r, *compiled);
            return {std::move(compiled), std::move(checkpoint), simple};
        }
        invalid_message("Unknown initial world kind.");
    }

} // namespace serakki::skb3::construct
