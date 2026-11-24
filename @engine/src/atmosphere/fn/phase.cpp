#include "atmosphere/fn/phase.hpp"

#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "clock/schema/clock.hpp"
#include "definition/schema/index.hpp"

#include <cstddef>
#include <vector>

namespace serakki::atmosphere {

    definition::Index phase(const Definition &definition, serakki::clock::Clock clock) noexcept {
        const auto &phases = definition.phases;
        for (std::size_t index = phases.size(); index-- > 0;) {
            if (phases[index].time.milliseconds <= clock.milliseconds) {
                return static_cast<definition::Index>(index);
            }
        }
        return static_cast<definition::Index>(phases.size() - 1);
    }

} // namespace serakki::atmosphere
