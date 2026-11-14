#include "counter/schema/counter.hpp"

#include <cmath>

namespace serakki {

CounterNumber::CounterNumber(std::int32_t units) noexcept : units_(units) {}

std::expected<CounterNumber, CounterNumberIssue> CounterNumber::from_number(double value) {
    if (!std::isfinite(value))
        return std::unexpected(CounterNumberIssue::non_finite);
    if (std::abs(value) > 1'000'000.0)
        return std::unexpected(CounterNumberIssue::out_of_range);
    const double scaled = value * 100.0;
    const double lower = std::floor(scaled);
    // Match JS ties toward +infinity without rounding a scaled+0.5 intermediate.
    const double units = scaled - lower < 0.5 ? lower : lower + 1.0;
    return CounterNumber{static_cast<std::int32_t>(units)};
}

std::expected<CounterNumber, CounterNumberIssue>
CounterNumber::from_hundredths(std::int64_t value) {
    if (value < -100'000'000 || value > 100'000'000)
        return std::unexpected(CounterNumberIssue::out_of_range);
    return CounterNumber{static_cast<std::int32_t>(value)};
}

std::int32_t CounterNumber::hundredths() const noexcept { return units_; }

double CounterNumber::number() const noexcept { return static_cast<double>(units_) / 100.0; }

bool CounterState::is_valid() const noexcept {
    return (min || max) && (!min || !max || min->hundredths() <= max->hundredths()) &&
           (!min || value.hundredths() >= min->hundredths()) &&
           (!max || value.hundredths() <= max->hundredths());
}

} // namespace serakki
