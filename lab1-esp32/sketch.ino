#include "SmartGardenController.h"

// =====================================================
// Smart Garden v2.0 - ESP32 C++ OOP Architecture
// =====================================================

SmartGardenController garden;

void setup() {
  garden.begin();
}

void loop() {
  garden.loop();
}
