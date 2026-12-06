#include "SmartGardenController.h"

// =====================================================
// Smart Garden - ESP32 C++ OOP Architecture
// =====================================================

SmartGardenController garden;

void setup() {
  garden.begin();
}

void loop() {
  garden.loop();
}
