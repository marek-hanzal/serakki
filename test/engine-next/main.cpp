#include <cstdio>
#include <exception>

void run_memory_tests();
void run_catalog_tests();
void run_world_tests();
void run_receipt_tests();
void run_condition_tests();
void run_wire_tests();
void run_admission_tests();
void run_import_tests();
void run_outcome_tests();
void run_production_tests();
void run_construction_tests();
void run_movement_tests();
void run_outcome_application_tests();
void run_simulation_tests();

int main() {
    try {
        std::fputs("[engine-next] scoped page ownership\n", stderr);
        run_memory_tests();
        std::fputs("[engine-next] immutable catalogue admission\n", stderr);
        run_catalog_tests();
        std::fputs("[engine-next] closed World mutation and rollback\n", stderr);
        run_world_tests();
        std::fputs("[engine-next] scoped stable receipt storage\n", stderr);
        run_receipt_tests();
        std::fputs("[engine-next] compiled pinned Condition facts\n", stderr);
        run_condition_tests();
        std::fputs("[engine-next] numeric byte ingress and output ownership\n", stderr);
        run_wire_tests();
        std::fputs("[engine-next] complete checked ingress and restore\n", stderr);
        run_admission_tests();
        run_import_tests();
        std::fputs("[engine-next] selected plans and deterministic material payment\n", stderr);
        run_outcome_tests();
        run_production_tests();
        std::fputs("[engine-next] provisional construction and reset settlement\n", stderr);
        run_construction_tests();
        std::fputs("[engine-next] routing and atomic interactions\n", stderr);
        run_movement_tests();
        std::fputs("[engine-next] closed Outcome application and lifetime succession\n", stderr);
        run_outcome_application_tests();
        std::fputs("[engine-next] due-only fixed-step credit and birth cohorts\n", stderr);
        run_simulation_tests();
        std::puts("Independent engine-next ownership scenarios passed");
        return 0;
    } catch (const std::exception &error) {
        std::fprintf(stderr, "%s\n", error.what());
        return 1;
    } catch (...) {
        std::fputs("Unknown independent engine-next scenario failure\n", stderr);
        return 1;
    }
}
