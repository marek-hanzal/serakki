#include "game_json/service/json_output.hpp"

#include "js_text/service/append_json_text.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <limits>
#include <numeric>
#include <stdexcept>

namespace serakki {
namespace {
template <typename Integer> void integer(std::pmr::string &output, Integer value) {
    std::array<char, 32> buffer{};
    const auto result = std::to_chars(buffer.data(), buffer.data() + buffer.size(), value);
    if (result.ec != std::errc{})
        throw std::logic_error("JSON integer did not fit its bounded buffer");
    output.append(buffer.data(), static_cast<std::size_t>(result.ptr - buffer.data()));
}
} // namespace

JsonOutput::JsonOutput()
    : bytes_memory_(std::pmr::new_delete_resource()), bytes_(&bytes_memory_),
      cursors_(std::pmr::new_delete_resource()), record_(std::pmr::new_delete_resource()),
      record_order_(std::pmr::new_delete_resource()) {}

void JsonOutput::begin() noexcept {
    bytes_.clear();
    cursors_.clear();
    finish_record();
    allocations_at_begin_ = bytes_memory_.counters().allocations;
}
void JsonOutput::complete() noexcept {
    completed_ = {bytes_.size(), bytes_.capacity(),
                  bytes_memory_.counters().allocations - allocations_at_begin_};
    // Never retain borrowed DOM/identity views after the consumer copied bytes.
    cursors_.clear();
    finish_record();
}
void JsonOutput::release() noexcept {
    std::pmr::string empty_bytes(bytes_.get_allocator().resource());
    bytes_.swap(empty_bytes);
    std::pmr::vector<DomCursor> empty_cursors(cursors_.get_allocator().resource());
    cursors_.swap(empty_cursors);
    std::pmr::vector<JsonRecordRow> empty_record(record_.get_allocator().resource());
    record_.swap(empty_record);
    std::pmr::vector<std::size_t> empty_order(record_order_.get_allocator().resource());
    record_order_.swap(empty_order);
    completed_ = {};
    allocations_at_begin_ = bytes_memory_.counters().allocations;
}
void JsonOutput::raw(std::string_view trusted_json) { bytes_.append(trusted_json); }
void JsonOutput::character(char value) { bytes_ += value; }
void JsonOutput::string(std::string_view utf8) { append_json_text(bytes_, utf8); }
void JsonOutput::signed_integer(std::int64_t value) { integer(bytes_, value); }
void JsonOutput::unsigned_integer(std::uint64_t value) { integer(bytes_, value); }
void JsonOutput::number(double value) {
    if (!std::isfinite(value)) {
        raw("null");
        return;
    }
    if (value == 0.0 && std::signbit(value)) {
        raw("-0.0");
        return;
    }
    std::array<char, 64> buffer{};
    const auto result = std::to_chars(buffer.data(), buffer.data() + buffer.size(), value,
                                      std::chars_format::general);
    if (result.ec != std::errc{})
        throw std::logic_error("JSON float did not fit its bounded buffer");
    const std::string_view encoded{buffer.data(),
                                   static_cast<std::size_t>(result.ptr - buffer.data())};
    raw(encoded);
    if (encoded.find_first_of(".eE") == std::string_view::npos)
        raw(".0");
}
void JsonOutput::boolean(bool value) { raw(value ? "true" : "false"); }
std::string_view JsonOutput::view() const noexcept { return bytes_; }
JsonOutputStatistics JsonOutput::last_completed() const noexcept { return completed_; }
nlohmann::ordered_json JsonOutput::captured_dom_from_wire() const {
    return nlohmann::ordered_json::parse(bytes_);
}

void JsonOutput::value(const nlohmann::ordered_json &root) {
    using Json = nlohmann::ordered_json;
    cursors_.clear();
    struct CursorScope {
        std::pmr::vector<DomCursor> &cursors;
        ~CursorScope() noexcept { cursors.clear(); }
    } scope{cursors_};
    const Json *pending = &root;
    for (;;) {
        if (pending) {
            switch (pending->type()) {
            case Json::value_t::object:
            case Json::value_t::array: {
                const bool object = pending->is_object();
                character(object ? '{' : '[');
                cursors_.push_back({pending, pending->begin(), object});
                break;
            }
            case Json::value_t::string:
                string(pending->get_ref<const Json::string_t &>());
                break;
            case Json::value_t::number_integer:
                signed_integer(pending->get<Json::number_integer_t>());
                break;
            case Json::value_t::number_unsigned:
                unsigned_integer(pending->get<Json::number_unsigned_t>());
                break;
            case Json::value_t::number_float:
                number(pending->get<Json::number_float_t>());
                break;
            case Json::value_t::boolean:
                boolean(pending->get<bool>());
                break;
            case Json::value_t::null:
                raw("null");
                break;
            case Json::value_t::binary:
            case Json::value_t::discarded:
                throw std::logic_error("Only admitted JSON values can be written to the wire");
            }
            pending = nullptr;
        }
        if (cursors_.empty())
            return;
        auto &cursor = cursors_.back();
        if (cursor.next == cursor.source->end()) {
            character(cursor.object ? '}' : ']');
            cursors_.pop_back();
            continue;
        }
        if (cursor.comma)
            character(',');
        cursor.comma = true;
        const auto entry = cursor.next++;
        if (cursor.object) {
            string(entry.key());
            character(':');
        }
        pending = &*entry;
    }
}

void JsonOutput::begin_record() noexcept { finish_record(); }
void JsonOutput::record_key(std::string_view key) { record_.push_back({key, record_.size()}); }
std::span<const JsonRecordRow> JsonOutput::record_rows() {
    constexpr std::size_t small_record = 16;
    if (record_.size() <= small_record) {
        std::size_t count = 0;
        for (const auto entry : record_) {
            auto found =
                std::find_if(record_.begin(), record_.begin() + static_cast<std::ptrdiff_t>(count),
                             [&](const auto &row) { return row.key == entry.key; });
            if (found != record_.begin() + static_cast<std::ptrdiff_t>(count))
                found->index = entry.index;
            else
                record_[count++] = entry;
        }
        record_.resize(count);
        return record_;
    }
    record_order_.resize(record_.size());
    std::iota(record_order_.begin(), record_order_.end(), std::size_t{0});
    std::sort(record_order_.begin(), record_order_.end(), [&](auto first, auto second) {
        return record_[first].key == record_[second].key ? first < second
                                                         : record_[first].key < record_[second].key;
    });
    constexpr auto removed = std::numeric_limits<std::size_t>::max();
    for (std::size_t begin = 0; begin < record_order_.size();) {
        auto end = begin + 1;
        const auto first = record_order_[begin];
        while (end < record_order_.size() && record_[record_order_[end]].key == record_[first].key)
            ++end;
        record_[first].index = record_[record_order_[end - 1]].index;
        for (auto index = begin + 1; index < end; ++index)
            record_[record_order_[index]].index = removed;
        begin = end;
    }
    std::erase_if(record_, [&](const auto &row) { return row.index == removed; });
    return record_;
}
void JsonOutput::finish_record() noexcept {
    record_.clear();
    record_order_.clear();
}
} // namespace serakki
