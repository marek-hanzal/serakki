#include "wire/service/json_bytes.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <limits>
#include <optional>
#include <stdexcept>
#include <utility>

namespace serakki::next {
namespace {
using Json = nlohmann::ordered_json;

template <typename Integer> void append_integer(JsonBytes &output, Integer value) {
    std::array<char, 32> digits{};
    const auto encoded = std::to_chars(digits.data(), digits.data() + digits.size(), value);
    if (encoded.ec != std::errc{})
        throw std::logic_error("Bounded JSON integer conversion failed.");
    output.raw({digits.data(), static_cast<std::size_t>(encoded.ptr - digits.data())});
}

std::optional<std::uint32_t> array_index(std::string_view key) noexcept {
    if (key.empty() || key.size() > 10 || (key.size() != 1 && key.front() == '0'))
        return std::nullopt;
    std::uint64_t index = 0;
    for (const auto character : key) {
        if (character < '0' || character > '9')
            return std::nullopt;
        index = index * 10 + static_cast<unsigned>(character - '0');
    }
    // UINT32_MAX itself is an ordinary property in JavaScript.
    if (index >= std::numeric_limits<std::uint32_t>::max())
        return std::nullopt;
    return static_cast<std::uint32_t>(index);
}

void order_object(Json &object) {
    bool ordinary_seen = false, reorder = false;
    std::optional<std::uint32_t> previous;
    for (auto entry = object.begin(); entry != object.end(); ++entry) {
        if (const auto index = array_index(entry.key())) {
            reorder = reorder || ordinary_seen || (previous && *index < *previous);
            previous = index;
        } else {
            ordinary_seen = true;
        }
    }
    if (!reorder)
        return;
    std::vector<std::pair<std::uint32_t, std::string_view>> indices;
    indices.reserve(object.size());
    for (auto entry = object.begin(); entry != object.end(); ++entry)
        if (const auto index = array_index(entry.key()))
            indices.emplace_back(*index, entry.key());
    std::ranges::sort(indices, {}, &std::pair<std::uint32_t, std::string_view>::first);
    Json ordered = Json::object();
    ordered.get_ref<Json::object_t &>().reserve(object.size());
    for (const auto &[index, key] : indices) {
        static_cast<void>(index);
        ordered[std::string(key)] = std::move(object.at(key));
    }
    for (auto entry = object.begin(); entry != object.end(); ++entry)
        if (!array_index(entry.key()))
            ordered[entry.key()] = std::move(entry.value());
    object = std::move(ordered);
}

bool number_end(char value) noexcept {
    return value == ',' || value == ']' || value == '}' || value == ' ' || value == '\t' ||
           value == '\r' || value == '\n';
}

std::optional<std::string> retain_negative_zero(std::string_view source) {
    if (source.find("-0") == std::string_view::npos)
        return {};
    std::optional<std::string> rewritten;
    std::size_t copied = 0;
    bool quoted = false, escaped = false;
    for (std::size_t index = 0; index < source.size(); ++index) {
        const auto value = source[index];
        if (quoted) {
            if (escaped)
                escaped = false;
            else if (value == '\\')
                escaped = true;
            else if (value == '"')
                quoted = false;
        } else if (value == '"') {
            quoted = true;
        } else if (value == '-' &&
                   (index == 0 || source[index - 1] == ':' || source[index - 1] == '[' ||
                    source[index - 1] == ',' || source[index - 1] == ' ' ||
                    source[index - 1] == '\t' || source[index - 1] == '\r' ||
                    source[index - 1] == '\n') &&
                   index + 1 < source.size() && source[index + 1] == '0' &&
                   (index + 2 == source.size() || number_end(source[index + 2]))) {
            if (!rewritten)
                rewritten.emplace();
            rewritten->append(source.substr(copied, index - copied));
            rewritten->append("-0.0");
            ++index;
            copied = index + 1;
        }
    }
    if (rewritten)
        rewritten->append(source.substr(copied));
    return rewritten;
}

std::size_t utf8_width(std::string_view text, std::size_t index) {
    const auto first = static_cast<unsigned char>(text[index]);
    const std::size_t width = first >= 0xc2 && first <= 0xdf   ? 2
                              : first >= 0xe0 && first <= 0xef ? 3
                              : first >= 0xf0 && first <= 0xf4 ? 4
                                                               : 0;
    if (width == 0 || width > text.size() - index)
        throw std::invalid_argument("Wire text requires valid UTF-8.");
    for (std::size_t offset = 1; offset < width; ++offset) {
        const auto byte = static_cast<unsigned char>(text[index + offset]);
        if (byte < 0x80 || byte > 0xbf ||
            (offset == 1 && ((first == 0xe0 && byte < 0xa0) || (first == 0xed && byte > 0x9f) ||
                             (first == 0xf0 && byte < 0x90) || (first == 0xf4 && byte > 0x8f))))
            throw std::invalid_argument("Wire text requires valid UTF-8.");
    }
    return width;
}
} // namespace

void JsonBytes::clear() noexcept {
    bytes_.clear();
    cursors_.clear();
    growths_ = 0;
}

void JsonBytes::raw(std::string_view text) {
    const auto capacity = bytes_.capacity();
    bytes_.append(text);
    growths_ += static_cast<std::size_t>(bytes_.capacity() != capacity);
}

void JsonBytes::character(char value) {
    const auto capacity = bytes_.capacity();
    bytes_.push_back(value);
    growths_ += static_cast<std::size_t>(bytes_.capacity() != capacity);
}

void JsonBytes::integer(std::uint64_t value) { append_integer(*this, value); }
void JsonBytes::signed_integer(std::int64_t value) { append_integer(*this, value); }

void JsonBytes::number(double value) {
    if (!std::isfinite(value)) {
        raw("null");
        return;
    }
    if (value == 0 && std::signbit(value)) {
        raw("-0.0");
        return;
    }
    std::array<char, 64> digits{};
    const auto encoded = std::to_chars(digits.data(), digits.data() + digits.size(), value,
                                       std::chars_format::general);
    if (encoded.ec != std::errc{})
        throw std::logic_error("Bounded JSON number conversion failed.");
    const std::string_view text{digits.data(),
                                static_cast<std::size_t>(encoded.ptr - digits.data())};
    raw(text);
    if (text.find_first_of(".eE") == std::string_view::npos)
        raw(".0");
}

void JsonBytes::boolean(bool value) { raw(value ? "true" : "false"); }

void JsonBytes::quoted(std::string_view text) {
    constexpr std::string_view hex = "0123456789abcdef";
    character('"');
    std::size_t chunk = 0;
    for (std::size_t index = 0; index < text.size();) {
        const auto byte = static_cast<unsigned char>(text[index]);
        if (byte >= 0x80) {
            index += utf8_width(text, index);
            continue;
        }
        if (byte >= 0x20 && byte != '"' && byte != '\\') {
            ++index;
            continue;
        }
        raw(text.substr(chunk, index - chunk));
        switch (byte) {
        case '"':
            raw("\\\"");
            break;
        case '\\':
            raw("\\\\");
            break;
        case '\b':
            raw("\\b");
            break;
        case '\f':
            raw("\\f");
            break;
        case '\n':
            raw("\\n");
            break;
        case '\r':
            raw("\\r");
            break;
        case '\t':
            raw("\\t");
            break;
        default:
            raw("\\u00");
            character(hex[static_cast<std::size_t>(byte >> 4U)]);
            character(hex[static_cast<std::size_t>(byte & 0xfU)]);
            break;
        }
        chunk = ++index;
    }
    raw(text.substr(chunk));
    character('"');
}

void JsonBytes::value(const Json &root) {
    cursors_.clear();
    struct Cleanup {
        std::vector<Cursor> &cursors;
        ~Cleanup() noexcept { cursors.clear(); }
    } cleanup{cursors_};
    const Json *pending = &root;
    while (pending || !cursors_.empty()) {
        if (pending) {
            switch (pending->type()) {
            case Json::value_t::object:
            case Json::value_t::array: {
                const bool object = pending->is_object();
                character(object ? '{' : '[');
                cursors_.push_back({pending->begin(), pending->end(), object, false});
                break;
            }
            case Json::value_t::null:
                raw("null");
                break;
            case Json::value_t::boolean:
                boolean(pending->get<bool>());
                break;
            case Json::value_t::number_unsigned:
                integer(pending->get<std::uint64_t>());
                break;
            case Json::value_t::number_integer:
                signed_integer(pending->get<std::int64_t>());
                break;
            case Json::value_t::number_float:
                number(pending->get<double>());
                break;
            case Json::value_t::string:
                quoted(pending->get_ref<const std::string &>());
                break;
            case Json::value_t::binary:
            case Json::value_t::discarded:
                throw std::logic_error("Wire serialization requires admitted JSON values.");
            }
            pending = nullptr;
        }
        if (cursors_.empty())
            break;
        auto &frame = cursors_.back();
        if (frame.next == frame.end) {
            character(frame.object ? '}' : ']');
            cursors_.pop_back();
        } else {
            if (frame.separator)
                character(',');
            frame.separator = true;
            const auto entry = frame.next++;
            if (frame.object) {
                quoted(entry.key());
                character(':');
            }
            pending = &*entry;
        }
    }
}

void JsonBytes::complete() noexcept {
    completed_ = {bytes_.size(), bytes_.capacity(), growths_};
    cursors_.clear();
}

void JsonBytes::release() noexcept {
    std::string{}.swap(bytes_);
    std::vector<Cursor>{}.swap(cursors_);
    growths_ = 0;
    completed_ = {};
}

Json parse_numeric_json(std::string_view source) {
    if (source.empty())
        throw Failure(FailureCode::message, "Input must be valid numeric JSON.");
    const auto retained = retain_negative_zero(source);
    const std::string_view input = retained ? std::string_view(*retained) : source;
    try {
        return Json::parse(input.begin(), input.end(),
                           [](int, Json::parse_event_t event, Json &value) {
                               if (event == Json::parse_event_t::object_end)
                                   order_object(value);
                               return true;
                           });
    } catch (const Json::exception &) {
        throw Failure(FailureCode::message, "Input must be valid numeric JSON.");
    }
}

} // namespace serakki::next
