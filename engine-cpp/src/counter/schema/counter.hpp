#pragma once

#include <cstdint>
#include <expected>
#include <optional>

namespace serakki {

enum class CounterNumberIssue : std::uint8_t { non_finite, out_of_range };

class CounterNumber {
  public:
    CounterNumber() = default;
    [[nodiscard]] static std::expected<CounterNumber, CounterNumberIssue> from_number(double value);
    [[nodiscard]] static std::expected<CounterNumber, CounterNumberIssue>
    from_hundredths(std::int64_t value);
    [[nodiscard]] std::int32_t hundredths() const noexcept;
    [[nodiscard]] double number() const noexcept;

    friend bool operator==(CounterNumber, CounterNumber) = default;

  private:
    explicit CounterNumber(std::int32_t units) noexcept;
    std::int32_t units_{};
};

struct CounterState {
    CounterNumber value;
    std::optional<CounterNumber> min;
    std::optional<CounterNumber> max;

    [[nodiscard]] bool is_valid() const noexcept;
    friend bool operator==(const CounterState &, const CounterState &) = default;
};

} // namespace serakki
