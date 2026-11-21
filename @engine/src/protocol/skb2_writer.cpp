// long-file: 287 lines; reusable byte-buffer SKB2 encoder for values, command replies, and typed failures.
#include "protocol/skb2_writer.hpp"

#include "error/failure.hpp"
#include "error/world_issue.hpp"
#include "kernel/counter.hpp"
#include "protocol/skb2.hpp"

#include <array>
#include <bit>
#include <charconv>
#include <cmath>
#include <stdexcept>
#include <utility>
#include <string>
#include <system_error>
#include <type_traits>
#include <variant>

namespace neon {

void Skb2Writer::begin_value() {
    u32(skb2::kMagic);
    u8(static_cast<std::uint8_t>(skb2::MessageKind::value));
}

void Skb2Writer::begin_command_reply(
    std::uint64_t sequence,
    Identity cursor,
    std::uint32_t event_count,
    bool has_core_ms
) {
    u32(skb2::kMagic);
    u8(static_cast<std::uint8_t>(skb2::MessageKind::command_reply));
    u8(has_core_ms ? 1U : 0U);
    safe_int(sequence);
    safe_int(cursor);
    u32(event_count);
}

void Skb2Writer::u8(std::uint8_t v) { buf_.push_back(v); }

void Skb2Writer::u32(std::uint32_t v) {
    if constexpr (std::endian::native == std::endian::big) v = std::byteswap(v);
    append(&v, 4);
}

void Skb2Writer::f64(double v) {
    if (!std::isfinite(v)) throw std::logic_error("Nonfinite number cannot enter SKB2.");
    auto bits = std::bit_cast<std::uint64_t>(v);
    if constexpr (std::endian::native == std::endian::big) bits = std::byteswap(bits);
    append(&bits, 8);
}

void Skb2Writer::safe_int(std::uint64_t v) {
    if (v > kMaxSafeInt) throw std::logic_error("Safe integer overflow in SKB2.");
    f64(static_cast<double>(v));
}

void Skb2Writer::raw_str(std::string_view s) {
    if (s.size() > 0xFFFFFFFFULL) throw std::length_error("SKB2 string too large.");
    u32(static_cast<std::uint32_t>(s.size()));
    append(s.data(), s.size());
}

void Skb2Writer::num_key(std::uint64_t v) {
    std::array<char, 24> tmp{};
    const auto [ptr, ec] = std::to_chars(tmp.data(), tmp.data() + tmp.size(), v);
    if (ec != std::errc{}) throw std::logic_error("Decimal key encode failed.");
    raw_str(std::string_view(tmp.data(), static_cast<std::size_t>(ptr - tmp.data())));
}

void Skb2Writer::null_val() { u8(static_cast<std::uint8_t>(skb2::ValueTag::null_v)); }

void Skb2Writer::bool_val(bool v) {
    u8(static_cast<std::uint8_t>(v ? skb2::ValueTag::true_v : skb2::ValueTag::false_v));
}

void Skb2Writer::num_val(double v) {
    u8(static_cast<std::uint8_t>(skb2::ValueTag::number_v));
    f64(v);
}

void Skb2Writer::int_val(std::uint64_t v) {
    u8(static_cast<std::uint8_t>(skb2::ValueTag::number_v));
    safe_int(v);
}

void Skb2Writer::str_val(std::string_view s) {
    u8(static_cast<std::uint8_t>(skb2::ValueTag::string_v));
    raw_str(s);
}

void Skb2Writer::array(std::size_t count) {
    if (count > 0xFFFFFFFFULL) throw std::length_error("SKB2 array overflow.");
    u8(static_cast<std::uint8_t>(skb2::ValueTag::array_v));
    u32(static_cast<std::uint32_t>(count));
}

void Skb2Writer::object(std::size_t count) {
    if (count > 0xFFFFFFFFULL) throw std::length_error("SKB2 object overflow.");
    u8(static_cast<std::uint8_t>(skb2::ValueTag::object_v));
    u32(static_cast<std::uint32_t>(count));
}

std::size_t Skb2Writer::open_array() {
    u8(static_cast<std::uint8_t>(skb2::ValueTag::array_v));
    const std::size_t off = buf_.size();
    u32(0);
    return off;
}

void Skb2Writer::close_array(std::size_t count_offset, std::size_t count) {
    if (count > 0xFFFFFFFFULL) throw std::length_error("SKB2 array overflow.");
    auto c = static_cast<std::uint32_t>(count);
    if constexpr (std::endian::native == std::endian::big) c = std::byteswap(c);
    std::memcpy(buf_.data() + count_offset, &c, 4);
}

void Skb2Writer::bin_loc(BoardLoc loc) {
    safe_int(loc.space);
    safe_int(loc.x);
    safe_int(loc.y);
}

void Skb2Writer::bin_counter(CounterState c) {
    u8(c.bounds.mask);
    f64(c.value.number());
    if (c.bounds.mask & CounterBounds::kHasMin) f64(static_cast<double>(c.bounds.min_u) / 100.0);
    if (c.bounds.mask & CounterBounds::kHasMax) f64(static_cast<double>(c.bounds.max_u) / 100.0);
}

void Skb2Writer::val_loc(BoardLoc loc) {
    object(2);
    field("space", loc.space);
    key("position");
    object(2);
    field("x", loc.x);
    field("y", loc.y);
}

void Skb2Writer::val_counter(CounterState c) {
    const std::size_t n = 1U + ((c.bounds.mask & CounterBounds::kHasMin) ? 1U : 0U) +
                          ((c.bounds.mask & CounterBounds::kHasMax) ? 1U : 0U);
    object(n);
    field("value", c.value.number());
    if (c.bounds.mask & CounterBounds::kHasMin)
        field("min", static_cast<double>(c.bounds.min_u) / 100.0);
    if (c.bounds.mask & CounterBounds::kHasMax)
        field("max", static_cast<double>(c.bounds.max_u) / 100.0);
}

namespace {

std::string_view sched_reason_str(ScheduleIssueReason r) noexcept {
    switch (r) {
    case ScheduleIssueReason::unexpected:
        return "unexpected-state";
    case ScheduleIssueReason::missing:
        return "missing-state";
    case ScheduleIssueReason::invalid_phase:
        return "invalid-phase";
    }
    std::unreachable();
}

void write_issue(Skb2Writer &w, const WorldIssue &issue) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, CounterIssue>) {
                w.object(4);
                w.field("type", "item:counter");
                w.field("itemId", e.item);
                w.field("counterUid", e.counter);
                w.field("reason", e.known ? "invalid" : "unexpected");
            } else if constexpr (std::is_same_v<T, ScheduleIssue>) {
                w.object(3);
                w.field("type", "item:schedule");
                w.field("itemId", e.item);
                w.field("reason", sched_reason_str(e.reason));
            } else if constexpr (std::is_same_v<T, AtmosphereIssue>) {
                w.object(2);
                w.field("type", "atmosphere:state");
                w.field("space", e.space);
            } else if constexpr (std::is_same_v<T, PlaylistIssue>) {
                w.object(2);
                w.field("type", "music:playlist-missing");
                w.field("playlistUid", e.playlist);
            } else if constexpr (std::is_same_v<T, JobReferenceIssue>) {
                w.object(e.recipe ? 4U : 3U);
                w.field("type", e.recipe ? "job:line-missing" : "job:owner-missing");
                w.field("jobId", e.job);
                w.field("ownerItemId", e.owner);
                if (e.recipe) w.field("productionUid", *e.recipe);
            } else if constexpr (std::is_same_v<T, JobTimeIssue>) {
                w.object(5);
                w.field("type", "job:time-invalid");
                w.field("jobId", e.job);
                w.field("durationMs", e.duration);
                w.field("remainingMs", e.remaining);
                w.field("reason", e.duration > kMaxSafeInt ? "invalid-duration" : "remaining-exceeds-duration");
            } else if constexpr (std::is_same_v<T, LocationIssue>) {
                w.object(3);
                w.field("type", "location:unavailable");
                w.field("itemId", e.item);
                w.key("location");
                w.val_loc(e.location);
            } else if constexpr (std::is_same_v<T, OccupiedLocationIssue>) {
                w.object(3);
                w.field("type", "location:occupied");
                w.key("itemIds");
                w.array(e.items.size());
                for (Identity id : e.items) w.int_val(id);
                w.key("location");
                w.val_loc(e.location);
            }
        },
        issue
    );
}

} // namespace

void Skb2Writer::val_failure(const Failure &f) {
    const auto code = static_cast<std::uint32_t>(f.wire_code());
    if (const auto *refs = std::get_if<std::vector<FailureRef>>(&f.payload());
        refs && !refs->empty()) {
        array(1 + refs->size());
        int_val(code);
        for (const auto &r : *refs) {
            array(2);
            int_val(static_cast<std::uint8_t>(r.field));
            std::visit(
                [&](const auto &v) {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_same_v<T, SingleJobRef>) {
                        array(1);
                        int_val(v.id);
                    } else if constexpr (std::is_same_v<T, std::string>) {
                        str_val(v);
                    } else {
                        int_val(v);
                    }
                },
                r.value
            );
        }
    } else if (const auto *inter = std::get_if<InteractionFailureDetail>(&f.payload())) {
        object(4);
        field("code", code);
        field("interactionUid", inter->rule_uid);
        field("branch", inter->receiver ? "target" : "dragged");
        key("detail");
        object(2);
        if (inter->changed_item) {
            field("reason", "subject-changed");
            field("itemId", inter->changed_item);
        } else {
            field("reason", "availability-unmet");
            key("condition");
            const auto &g = inter->condition;
            const std::size_t cnt = 2U + (g.condition_uid ? 1U : 0U) +
                                    (g.witness.group_uid ? 1U : 0U) +
                                    (g.witness.rule_index != kNoDef ? 1U : 0U);
            object(cnt);
            field("active", g.active);
            field("hasHint", g.has_hint);
            if (g.condition_uid) field("conditionUid", g.condition_uid);
            if (g.witness.group_uid) field("ruleSetUid", g.witness.group_uid);
            if (g.witness.rule_index != kNoDef) field("ruleIndex", g.witness.rule_index);
        }
    } else if (const auto *issues = std::get_if<std::vector<WorldIssue>>(&f.payload())) {
        object(2);
        field("code", code);
        key("result");
        object(1);
        key("issues");
        array(issues->size());
        for (const auto &iss : *issues) write_issue(*this, iss);
    } else {
        object(1);
        field("code", code);
    }
}

} // namespace neon
