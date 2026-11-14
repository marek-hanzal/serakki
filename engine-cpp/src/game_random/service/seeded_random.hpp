#pragma once

#include <array>
#include <cstdint>
#include <memory>
#include <string_view>

namespace serakki {

class RuntimeMemory;

struct SeedTicket {
    std::array<char, 64> bytes{};
    std::uint8_t size{};

    [[nodiscard]] std::string_view view() const noexcept { return {bytes.data(), size}; }
};

// Shared state and its allocator lease retire together. A copy pins gameplay entropy;
// the first subsequent draw detaches it without changing any predecessor's next draw.
class SeededRandom {
  public:
    SeededRandom(std::string_view utf8_seed, std::shared_ptr<RuntimeMemory> memory);
    SeededRandom(const SeededRandom &) = default;
    SeededRandom(SeededRandom &&) noexcept = default;
    SeededRandom &operator=(SeededRandom other) noexcept;
    void swap(SeededRandom &other) noexcept;

    [[nodiscard]] std::uint64_t next_u64();
    [[nodiscard]] double next_f64();
    [[nodiscard]] double next_between(double min, double max);

  private:
    struct State;
    State &writable_state();

    // Declaration order keeps the resource alive through State/control-block destruction.
    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<State> state_;
};

// ECMAScript Number::toString spelling, including decimal/exponent thresholds and -0.
// The returned value owns its small buffer and allocates no string storage.
[[nodiscard]] SeedTicket seed_ticket(double value);

} // namespace serakki
