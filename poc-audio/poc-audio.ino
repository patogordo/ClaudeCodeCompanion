// POC: toca uma música de verdade (PCM na flash) num alto-falante pelo PWM do GPIO4 da ESP32-C3 SuperMini.
// A portadora do PWM fica em 78 kHz, longe do ouvido; o próprio alto-falante filtra e sobra só o áudio.
// Troque a música com: python3 converter.py arquivo.mp3
// Botão BOOT (GPIO9) toca de novo.

#include "musica.h"

#define SPEAKER_PIN 4
#define BOOT_PIN 9
#define VOLUME 100  // 0 a 100

void playMusic() {
  const uint32_t period = 1000000 / MUSICA_RATE;  // 62 us por amostra
  uint32_t next = micros();
  for (size_t i = 0; i < sizeof(MUSICA); i++) {
    int s = 128 + ((int)MUSICA[i] - 128) * VOLUME / 100;
    while ((int32_t)(micros() - next) < 0) {}  // espera ativa: só um POC, nada mais roda enquanto toca
    ledcWrite(SPEAKER_PIN, s);
    next += period;
  }
  ledcWrite(SPEAKER_PIN, 0);  // em silêncio, nada de corrente no alto-falante
}

void setup() {
  Serial.begin(115200);
  pinMode(BOOT_PIN, INPUT_PULLUP);
  ledcAttach(SPEAKER_PIN, 78125, 8);  // 80 MHz / 256 / 4: 8 bits, um valor por amostra
  ledcWrite(SPEAKER_PIN, 0);
  // não toca sozinho ao ligar: só depois de montar o circuito e apertar o BOOT
}

void loop() {
  if (digitalRead(BOOT_PIN) == LOW) {
    Serial.printf("Tocando %u s de música\n", (unsigned)(sizeof(MUSICA) / MUSICA_RATE));
    playMusic();
  }
}
