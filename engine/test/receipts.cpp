#include "receipt/service/receipt_arena.hpp"
#include <stdexcept>

namespace {
    using namespace serakki;

    void require(bool condition, const char *message) {
        if (!condition)
            throw std::runtime_error(message);
    }

    CounterNumber number(double value) {
        const auto admitted = CounterNumber::admit(value);
        if (!admitted)
            throw std::runtime_error("Invalid Counter fixture value");
        return *admitted;
    }
} // namespace

void run_receipt_tests() {
    ReceiptArena arena;
    const auto prefix = arena.reserve();
    const auto child = arena.mark();
    CapturedItem discarded;
    discarded.id = 11;
    discarded.counters.emplace();
    discarded.counters->push_back({10, {number(3), {0, 500, 3}}});
    const auto rejected_capture = arena.capture(std::move(discarded));
    arena.append<RemovalRecord>(RemovalRecord{rejected_capture});
    arena.truncate(child);
    require(
        arena.size() == 1 && std::holds_alternative<std::monostate>(arena.at(prefix)),
        "Child receipt rollback removed its ancestor prefix"
    );
    arena.fill<WorkRecord>(prefix, WorkRecord{WorkEvent::admitted, 1, 12, 2, 3, 4});
    const auto *stable_prefix = &arena.at(prefix);
    CapturedItem retained;
    retained.id = 13;
    retained.counters.emplace();
    retained.counters->push_back({10, {number(7), {0, 1000, 3}}});
    const auto capture = arena.capture(std::move(retained));
    const auto *stable_capture = &arena.capture(capture);
    for (std::uint32_t i = 0; i < 200; ++i) {
        arena.append<RemovalRecord>(RemovalRecord{capture});
        CapturedItem extra;
        extra.id = 100 + i;
        static_cast<void>(arena.capture(std::move(extra)));
    }
    require(
        &arena.at(prefix) == stable_prefix && &arena.capture(capture) == stable_capture &&
            stable_capture->id == 13 && stable_capture->counters &&
            stable_capture->counters->front().state.value.number() == 7,
        "Receipt block growth moved live values or borrowed terminal data"
    );
    bool refused = false;
    try {
        arena.fill<ResetRecord>(prefix, ResetRecord{1, 100});
    } catch (const std::logic_error &) {
        refused = true;
    }
    require(
        refused && std::holds_alternative<WorkRecord>(arena.at(prefix)),
        "A filled prefix was overwritten by another scope"
    );
    arena.clear();
    require(
        arena.size() == 0 && arena.reserve() == 0,
        "Command receipt storage did not reset its live prefix"
    );
    arena.fill<ResetRecord>(0, ResetRecord{1, 100});
    require(
        std::get<ResetRecord>(arena.at(0)).definition == 100,
        "Reused raw receipt storage did not start a new live object"
    );
}
