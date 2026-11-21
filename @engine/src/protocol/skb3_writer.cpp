#include "protocol/skb3_writer.hpp"

#include "error/failure.hpp"
#include "error/world_issue.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"

#include <bit>
#include <cmath>
#include <new>
#include <stdexcept>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>
#include <cstring>

namespace neon {

void Skb3Writer::grow(std::size_t extra) {
    std::size_t next = capacity_ == 0 ? 4096U : capacity_;
    while (next - size_ < extra) {
        if (next > (static_cast<std::size_t>(-1) >> 1U)) throw std::bad_alloc();
        next <<= 1U;
    }
    auto buf = std::make_unique_for_overwrite<std::uint8_t[]>(next);
    if (size_ > 0) std::memcpy(buf.get(), data_.get(), size_);
    data_ = std::move(buf);
    capacity_ = next;
}

void Skb3Writer::f64(double v) {
    if (!std::isfinite(v)) [[unlikely]]
        throw std::logic_error("Nonfinite number cannot enter SKB3.");
    v += 0.0; // Normalize -0.0 to +0.0.
    if (const auto units = skb3::hundredths(v)) {
        hundredths_i64(*units);
        return;
    }
    std::uint8_t *p = alloc(9);
    p[0] = 1U;
    auto bits = std::bit_cast<std::uint64_t>(v);
    if constexpr (std::endian::native == std::endian::big) bits = std::byteswap(bits);
    std::memcpy(p + 1, &bits, 8);
}

void Skb3Writer::text(std::string_view s) {
    varint(s.size());
    if (!s.empty()) std::memcpy(alloc(s.size()), s.data(), s.size());
}

namespace {

std::uint8_t sched_reason_code(ScheduleIssueReason r) noexcept {
    switch (r) {
    case ScheduleIssueReason::unexpected: return 0;
    case ScheduleIssueReason::missing: return 1;
    case ScheduleIssueReason::invalid_phase: return 2;
    }
    std::unreachable();
}

void write_issue(Skb3Writer &w, const WorldIssue &issue) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, CounterIssue>) {
                w.u8(0);
                w.varint(e.item);
                w.varint(e.counter);
                w.bool_val(e.known);
            } else if constexpr (std::is_same_v<T, ScheduleIssue>) {
                w.u8(1);
                w.varint(e.item);
                w.u8(sched_reason_code(e.reason));
            } else if constexpr (std::is_same_v<T, AtmosphereIssue>) {
                w.u8(2);
                w.varint(e.space);
            } else if constexpr (std::is_same_v<T, PlaylistIssue>) {
                w.u8(3);
                w.varint(e.playlist);
            } else if constexpr (std::is_same_v<T, JobReferenceIssue>) {
                if (e.recipe) {
                    w.u8(5);
                    w.varint(e.job);
                    w.varint(e.owner);
                    w.varint(*e.recipe);
                } else {
                    w.u8(4);
                    w.varint(e.job);
                    w.varint(e.owner);
                }
            } else if constexpr (std::is_same_v<T, JobTimeIssue>) {
                w.u8(6);
                w.varint(e.job);
                w.varint(e.duration);
                w.varint(e.remaining);
                w.u8(e.duration > kMaxSafeInt ? 0U : 1U);
            } else if constexpr (std::is_same_v<T, LocationIssue>) {
                w.u8(7);
                w.varint(e.item);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, OccupiedLocationIssue>) {
                w.u8(8);
                w.varint(e.items.size());
                for (serakki::identity::Identity id : e.items) w.varint(id);
                w.write_loc(e.location);
            }
        },
        issue
    );
}

} // namespace

void Skb3Writer::write_failure(const Failure &f) {
    const auto code = static_cast<std::uint32_t>(f.wire_code());
    if (const auto *refs = std::get_if<std::vector<FailureRef>>(&f.payload());
        refs && !refs->empty()) {
        u8(1);
        varint(code);
        varint(refs->size());
        for (const auto &r : *refs) {
            u8(static_cast<std::uint8_t>(r.field));
            std::visit(
                [&](const auto &v) {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_same_v<T, SingleJobRef>) {
                        varint(v.id);
                    } else if constexpr (std::is_same_v<T, std::string>) {
                        text(v);
                    } else {
                        varint(v);
                    }
                },
                r.value
            );
        }
    } else if (const auto *inter = std::get_if<InteractionFailureDetail>(&f.payload())) {
        u8(2);
        varint(code);
        varint(inter->rule_uid);
        u8(inter->receiver ? 1U : 0U);
        if (inter->changed_item) {
            u8(0);
            varint(inter->changed_item);
        } else {
            u8(1);
            const auto &g = inter->condition;
            const std::uint8_t fl = static_cast<std::uint8_t>(
                (g.active ? 1U : 0U) | (g.has_hint ? 2U : 0U) | (g.condition_uid ? 4U : 0U) |
                (g.witness.group_uid ? 8U : 0U) | (g.witness.rule_index != kNoDef ? 16U : 0U)
            );
            u8(fl);
            if (g.condition_uid) varint(g.condition_uid);
            if (g.witness.group_uid) varint(g.witness.group_uid);
            if (g.witness.rule_index != kNoDef) varint(g.witness.rule_index);
        }
    } else if (const auto *issues = std::get_if<std::vector<WorldIssue>>(&f.payload())) {
        u8(3);
        varint(code);
        varint(issues->size());
        for (const auto &iss : *issues) write_issue(*this, iss);
    } else {
        u8(0);
        varint(code);
    }
}

} // namespace neon
