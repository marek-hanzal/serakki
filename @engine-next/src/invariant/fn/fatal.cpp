#include "invariant/fn/fatal.hpp"

#include <boost/assert/source_location.hpp>
#include <cstdio>
#include <cstdlib>
#include <exception>

namespace serakki::inline next {
    void fatal(std::string_view what) noexcept {
        std::fprintf(stderr, "serakki engine fatal: %.*s\n", static_cast<int>(what.size()), what.data());
        std::abort();
    }
} // namespace serakki::inline next

// Boost reports precondition violations through these hooks when exceptions are
// disabled; inside the engine they are invariant failures.
namespace boost {
    [[noreturn]] void throw_exception(const std::exception &error) {
        serakki::next::fatal(error.what());
    }

    [[noreturn]] void throw_exception(const std::exception &error, const boost::source_location &) {
        serakki::next::fatal(error.what());
    }
} // namespace boost
