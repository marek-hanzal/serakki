#pragma once

#include "atmosphere/schema/atmosphere_receipt.hpp"
#include "counter/schema/counter.hpp"
#include "space/schema/space_receipt.hpp"
#include "wire/service/json_bytes.hpp"
#include "work/schema/job.hpp"
#include "world/schema/item.hpp"

namespace serakki::next {
void append_location(JsonBytes &output, BoardLocation location);
void append_counter(JsonBytes &output, CounterReceipt counter);
void append_space(JsonBytes &output, SpaceReceipt space);
void append_job(JsonBytes &output, PaidJob job);
void append_atmosphere(JsonBytes &output, const AtmosphereReceipt &atmosphere);
} // namespace serakki::next
