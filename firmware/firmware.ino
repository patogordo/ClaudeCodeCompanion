// Claude Code Companion: firmware do Seeed XIAO ESP32-C3.
// O corpo é o mascote do Claude Code; os olhos são as duas janelinhas dele, com LEDs atrás de um difusor branco.
// Os olhos e o buzzer mostram o que o Claude Code está fazendo. Os comandos chegam por BLE, do plugin ou do portal, e
// pela serial (Wokwi e testes): um comando de texto por escrita ou por linha. O protocolo está em docs/protocolo.md;
// shared/protocol.ts e plugin/bin/companion usam os mesmos UUIDs e estados (há teste).
// Com o Wi-Fi configurado (comandos wifi e mqtt), também recebe comandos assinados pela internet, por MQTT com TLS.
#include <Adafruit_NeoPixel.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <Preferences.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_sleep.h>
#include <mbedtls/md.h>

#define FW_VERSION "1.7.0"
#define BLE_NAME "Claude Companion"
#define SERVICE_UUID "5d1e0000-23fd-4dbe-89ca-ba268b36c947"
#define COMMAND_UUID "5d1e0001-23fd-4dbe-89ca-ba268b36c947"
#define STATUS_UUID "5d1e0002-23fd-4dbe-89ca-ba268b36c947"

// Pinos pelo número do GPIO, o impresso na ESP32-C3 SuperMini (no XIAO: 5 = D3, 6 = D4). Ligações em docs/hardware.md.
// LEDs fora dos GPIO20 e 21 (UART0, onde o boot escreve o log) e dos GPIO8 e 9 (strapping).
#define LEFT_EYE_PIN 5   // o olho esquerdo de quem olha de frente
#define RIGHT_EYE_PIN 6
#define EYE_PIXELS 2     // por olho: a janelinha do mascote tem um pixel de largura por dois de altura
#define LIT_ROWS 2       // quantas linhas acendem, de cima para baixo: 1 = só a pupila de cima, 2 = o olho inteiro
#define BUZZER_PIN 4
#define BUTTON_PIN 3     // só os GPIO0 a 5 acordam o C3 do deep sleep
#define BATTERY_PIN 2    // divisor 1:1 a partir do BAT+; sem bateria, no 3V3
#define LED_EN_PIN 10    // liga a alimentação dos LEDs; solto no deep sleep, o pull-down do MOSFET corta

const uint32_t HOLD_MS = 1000;   // segurar o botão para ligar e para desligar
const int LOW_BATTERY_MV = 3300; // abaixo disso, desliga sozinho para poupar a bateria

enum State { IDLE, THINKING, DONE, QUESTION, ERROR, STATE_COUNT };
const char *STATE_NAMES[STATE_COUNT] = {"idle", "thinking", "done", "question", "error"};

struct Rgb {
  uint8_t r, g, b;
};
// GREEN e RED puros: sem gama, as cores da tela (#00e65a e #ff1f1f) viram ciano e rosa no LED
const Rgb YELLOW = {255, 190, 0}, ORANGE = {255, 72, 0}, GREEN = {0, 255, 0}, BLUE = {30, 110, 255},
          RED = {255, 0, 0}, WHITE = {255, 255, 255};

// Cor e animação de cada estado: o comando look muda e guarda na flash. Mesma ordem de ANIMS em shared/protocol.ts.
enum Anim { APAGADO, FIXO, PULSAR, ALTERNAR, PISCAR, ANIM_COUNT };
struct Look {
  uint8_t anim;
  Rgb a, b;  // b só no alternar
};
const Look DEFAULT_LOOKS[STATE_COUNT] = {
    {APAGADO, WHITE, WHITE}, {ALTERNAR, YELLOW, ORANGE}, {FIXO, GREEN, GREEN}, {PULSAR, BLUE, BLUE}, {FIXO, RED, RED}};
Look looks[STATE_COUNT];

// Melodias: {frequência em Hz, duração em ms}; 0 Hz é pausa e {0, 0} encerra
struct Note {
  uint16_t hz, ms;
};
const Note SND_ON[] = {{523, 70}, {659, 70}, {784, 70}, {1047, 160}, {0, 0}};
const Note SND_OFF[] = {{1047, 70}, {784, 70}, {659, 70}, {523, 220}, {0, 0}};
const Note SND_DONE[] = {{1319, 70}, {0, 30}, {1760, 160}, {0, 0}};
const Note SND_ERROR[] = {{330, 120}, {0, 40}, {220, 280}, {0, 0}};
const Note SND_BEEP[] = {{1047, 60}, {0, 0}};
const Note SND_QUESTION[] = {{1175, 80}, {0, 60}, {1175, 80}, {0, 60}, {1568, 160}, {0, 0}};  // tum, tum, tim?
// "Estou aqui!": uma risadinha quando o Claude espera por você há muito tempo
const Note SND_HERE[] = {{1568, 50}, {0, 40}, {1760, 50}, {0, 40}, {1568, 50}, {0, 40}, {2093, 90}, {0, 0}};
// O som de cada estado e da risadinha: o comando sound muda e guarda na flash. Mesma ordem de SOUNDS e SOUND_SLOTS em
// shared/protocol.ts; o número é um som de fábrica (0 é silêncio) ou a melodia que a pessoa compôs, de até SOUND_MAX notas.
const Note *const SOUNDS[] = {nullptr, SND_DONE, SND_ERROR, SND_QUESTION, SND_HERE, SND_BEEP, SND_ON, SND_OFF};
const int SOUND_COUNT = sizeof SOUNDS / sizeof *SOUNDS;
enum Slot { HERE = STATE_COUNT, SLOT_COUNT };
const char *SLOT_NAMES[SLOT_COUNT] = {"idle", "thinking", "done", "question", "error", "here"};
const uint8_t DEFAULT_SOUNDS[SLOT_COUNT] = {0, 0, 1, 3, 2, 4};
const int SOUND_MAX = 300;  // SOUND_MAX em shared/protocol.ts (há teste); igual ao TUNE_MAX: cabe qualquer música salva
Note melodies[SLOT_COUNT][SOUND_MAX + 1];
const Note *sounds[SLOT_COUNT];
// A risadinha: a cada remindMin minutos parado em pronto, dúvida ou erro, e só remindMax vezes, para não incomodar
// quem saiu da mesa. O comando remind muda e guarda na flash; REMIND_DEFAULT em shared/protocol.ts (há teste).
const uint8_t REMIND_DEFAULT_MIN = 2, REMIND_DEFAULT_MAX = 3;
uint8_t remindMin = REMIND_DEFAULT_MIN, remindMax = REMIND_DEFAULT_MAX;
const Rgb PARTY[] = {RED, ORANGE, GREEN, BLUE, {190, 0, 255}, WHITE};
#include "songs.h"

Adafruit_NeoPixel eyes[2] = {{EYE_PIXELS, LEFT_EYE_PIN, NEO_GRB + NEO_KHZ800},
                             {EYE_PIXELS, RIGHT_EYE_PIN, NEO_GRB + NEO_KHZ800}};
Preferences prefs;

State state = IDLE;
uint8_t volume = 60, brightness = 40;  // 0 a 100, guardados na flash
uint8_t flip = 0;                      // bit 0: olho esquerdo montado de ponta-cabeça; bit 1: o direito. Na flash
uint32_t custom[2];                    // color: cima e embaixo, nos dois olhos, até o próximo estado
bool showCustom = false;
uint32_t eyeTestEnd = 0;               // até quando a pupila de cima fica branca, para conferir o flip
int batteryMv = 0, batteryPct = -1;    // -1: sem bateria (só USB, ou no Wokwi)

BLECharacteristic *statusChar = nullptr;
struct Line {
  char text[32];
};
QueueHandle_t inbox;  // comandos do BLE e do MQTT; os callbacks rodam em outras tasks e o loop é quem mexe nos LEDs

// ---------------- Rede (Wi-Fi e MQTT) ----------------
// Tudo da rede roda na task netTask, porque conectar o TLS leva segundos e o loop nunca bloqueia. A configuração chega
// pelos comandos wifi e mqtt (USB ou BLE) e vai para a task pela fila netQ; os comandos da internet voltam pelo inbox.
struct NetConfig {
  bool on;
  char ssid[33], pass[65], host[65], user[65], mpass[65];
};
NetConfig staged;            // o que os comandos wifi e mqtt montam; o "wifi on" guarda e manda para a task
char *editing = nullptr;     // o campo que o "wifi +" continua
size_t editingCap = 0;
QueueHandle_t netQ;          // uma NetConfig por vez (xQueueOverwrite)
enum Net { NET_OFF, NET_WIFI, NET_MQTT };
const char *NET_NAMES[] = {"off", "wifi", "mqtt"};
volatile uint8_t netState = NET_OFF;
volatile int8_t rssi = 0;
volatile bool netShutdown = false;  // desligando: a task avisa "offline" antes de o C3 dormir
char deviceId[33];                  // 16 bytes aleatórios em hexadecimal, gerados no primeiro boot
uint8_t deviceKey[32];              // chave do HMAC dos comandos da internet; só sai pelo pair (USB ou BLE)
uint32_t pairUntil = 0;             // depois do pair, o status local leva a chave por 10 s
// shortcut: só a raiz ISRG Root X1 (Let's Encrypt, vale até 2035), em que o broker termina hoje pela assinatura
// cruzada da Root YR; se o broker trocar de CA ou a Let's Encrypt largar a assinatura cruzada, acrescente a nova raiz
const char *ROOT_CA = R"(-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----)";

// ---------------- Som ----------------
const Note *song = nullptr;
uint32_t noteEnd = 0;
const Note *music = nullptr;  // começo da música tocando: os olhos piscam com as notas e os sons de estado ficam quietos

const int TUNE_MAX = 300;   // MAX_NOTES em shared/songs.ts (há teste)
Note tune[TUNE_MAX + 1];    // a música que o portal manda (new, +, tune); a posição a mais é o {0, 0} do fim
int tuneCount = 0;

void buzz(uint16_t hz) {
  if (!hz || !volume) {
    ledcWrite(BUZZER_PIN, 0);
    return;
  }
  ledcWriteTone(BUZZER_PIN, hz * 2);  // uma oitava acima, onde o piezo soa mais alto
  ledcWrite(BUZZER_PIN, 1 + volume * volume * 511 / 10000);  // ciclo de trabalho até 50%: o tom usa 10 bits
}

void play(const Note *s) {
  song = s;
  noteEnd = 0;
  music = nullptr;
}

void playMusic(const Note *s) {
  play(s);
  music = s;
}

void stopMusic() {
  if (!music) return;
  play(nullptr);
  buzz(0);
}

void soundTick(uint32_t now) {
  if (!song) return;
  if ((int32_t)(now - noteEnd) < 0) {
    if (music && (int32_t)(now - noteEnd) >= -20) buzz(0);  // separa notas repetidas
    return;
  }
  if (!song->ms) {
    buzz(0);
    song = nullptr;
    music = nullptr;
    return;
  }
  buzz(song->hz);
  noteEnd = now + song->ms;
  song++;
}

// Espera tocando o som: para as animações de ligar e desligar
void wait(uint32_t ms) {
  uint32_t end = millis() + ms;
  while ((int32_t)(end - millis()) > 0) {
    soundTick(millis());
    delay(1);
  }
}

// ---------------- Olhos ----------------
float breathe(uint32_t t, uint32_t period) { return (1 - cosf(TWO_PI * (t % period) / period)) / 2; }

// Linear de propósito: com gama, o repouso (nível baixo) e o brilho em 40% somem
uint32_t rgb(Rgb c, float level) { return Adafruit_NeoPixel::Color(c.r * level, c.g * level, c.b * level); }

// Cor no instante t (ms). O olho inteiro muda junto: com o difusor, LEDs em fases diferentes virariam uma cor só.
uint32_t colorAt(uint32_t t) {
  const Look &l = looks[state];
  switch (l.anim) {
    case FIXO:
      return rgb(l.a, 1);
    case PULSAR:
      return rgb(l.a, 0.35f + 0.65f * breathe(t, 1600));
    case ALTERNAR: {  // de fábrica, o pensando: entre amarelo e laranja vibrante
      float k = (sinf(TWO_PI * t / 1200.0f) + 1) / 2;
      Rgb c = {uint8_t(l.a.r + (l.b.r - l.a.r) * k), uint8_t(l.a.g + (l.b.g - l.a.g) * k),
               uint8_t(l.a.b + (l.b.b - l.a.b) * k)};
      return rgb(c, 1);
    }
    case PISCAR:
      return t % 1000 < 500 ? rgb(l.a, 1) : 0;
    default:  // apagado (de fábrica, o repouso): o difusor fica branco
      return 0;
  }
}

// A linha 0 é a de cima; com o olho invertido no flip, o LED de cima é o último da fita
int pixelOf(int e, int row) { return flip >> e & 1 ? EYE_PIXELS - 1 - row : row; }

void paint(int e, uint32_t c, int rows = LIT_ROWS) {
  eyes[e].clear();
  for (int row = 0; row < rows; row++) eyes[e].setPixelColor(pixelOf(e, row), c);
  eyes[e].show();
}

// As duas pupilas de um olho em cores diferentes (de brincadeira: com o difusor, elas se misturam um pouco)
void paintRows(int e, uint32_t top, uint32_t bottom) {
  eyes[e].setPixelColor(pixelOf(e, 0), top);
  eyes[e].setPixelColor(pixelOf(e, 1), bottom);
  eyes[e].show();
}

void fillAll(uint32_t c) {
  for (int e = 0; e < 2; e++) paint(e, c);
}

void showFrame(uint32_t t) {
  if ((int32_t)(eyeTestEnd - t) > 0) {  // depois do flip: só a pupila de cima, em branco, para conferir
    for (int e = 0; e < 2; e++) paint(e, rgb(WHITE, 1), 1);
    return;
  }
  if (!music || song == music) {
    if (!showCustom) return fillAll(colorAt(t));
    for (int e = 0; e < 2; e++) paintRows(e, custom[0], custom[1]);
    return;
  }
  int i = song - music - 1;  // a nota que está soando
  bool lit = music[i].hz && (int32_t)(noteEnd - t) > 20;
  for (int e = 0; e < 2; e++) {  // na festa, a pupila de cima e a de baixo trocam de cor em contratempo
    paintRows(e, lit ? rgb(PARTY[(i + e * 3) % 6], 1) : 0, lit ? rgb(PARTY[(i + e * 3 + 2) % 6], 1) : 0);
  }
}

void setRow(int row, uint32_t c) {  // a mesma linha nos dois olhos
  if (row >= LIT_ROWS) return;
  for (int e = 0; e < 2; e++) {
    eyes[e].setPixelColor(pixelOf(e, row), c);
    eyes[e].show();
  }
}

void applyBrightness() {
  for (auto &eye : eyes) eye.setBrightness(map(brightness, 0, 100, 0, 255));
}

// Ao ligar: os olhos abrem em branco (de baixo para cima), piscam duas vezes e se apagam devagar até o repouso
void bootAnimation() {
  play(SND_ON);
  uint32_t c = rgb(WHITE, 1);
  for (int row = EYE_PIXELS - 1; row >= 0; row--) {
    setRow(row, c);
    wait(150);
  }
  for (int blink = 0; blink < 2; blink++) {
    fillAll(0);
    wait(90);
    fillAll(c);
    wait(160);
  }
  wait(300);
  for (int level = 10; level >= 0; level--) {
    fillAll(rgb(WHITE, level / 10.0f));
    wait(40);
  }
}

// ---------------- Estado e status ----------------
void handle(String cmd);
void hexOf(const uint8_t *bytes, size_t n, char *out) {
  for (size_t i = 0; i < n; i++) sprintf(out + 2 * i, "%02x", bytes[i]);
}

// A chave só entra no status local (serial e BLE) nos 10 s depois do pair, nunca no que vai para o MQTT
String statusJson(bool local = true) {
  char key[65] = "";
  if (local && pairUntil) hexOf(deviceKey, 32, key);
  char buf[320];
  int n = snprintf(buf, sizeof buf,
                   "{\"fw\":\"%s\",\"state\":\"%s\",\"vol\":%d,\"bri\":%d,\"flip\":%d,\"bat\":%d,\"mv\":%d,\"i2c\":[],"
                   "\"net\":\"%s\",\"rssi\":%d,\"id\":\"%s\",\"remind\":[%d,%d]",
                   FW_VERSION, STATE_NAMES[state], volume, brightness, flip, batteryPct, batteryMv, NET_NAMES[netState],
                   netState == NET_OFF ? 0 : rssi, deviceId, remindMin, remindMax);
  snprintf(buf + n, sizeof buf - n, key[0] ? ",\"key\":\"%s\"}" : "}", key);
  return buf;
}

// Avisa a mudança nos dois caminhos: notificação no BLE e uma linha na serial (a ponte do simulador guarda a última)
void publishStatus() {
  String json = statusJson();
  Serial.println(json);
  if (!statusChar) return;
  statusChar->setValue(json.c_str());
  statusChar->notify();
}

// Junta os caracteres até o fim da linha, sem esperar: um comando que chega picotado não vira dois
void readSerial() {
  static String line;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (line.length()) handle(line);
      line = "";
    } else if (line.length() < 31) {
      line += c;
    }
  }
}

uint32_t stateSince = 0;
int reminders = 0;

void setState(State s) {
  // pronto e erro tocam sempre; os outros só ao entrar (a permissão e a pergunta chegam juntas, e o pensando se repete)
  if (sounds[s] && !music && (s == DONE || s == ERROR || s != state)) play(sounds[s]);
  state = s;
  stateSince = millis();
  reminders = 0;
  showCustom = false;
  publishStatus();
}

// ---------------- Energia ----------------
void sleepNow() {
  digitalWrite(LED_EN_PIN, LOW);
  esp_deep_sleep_enable_gpio_wakeup(1ULL << BUTTON_PIN, ESP_GPIO_WAKEUP_GPIO_LOW);
  esp_deep_sleep_start();
}

// Ao desligar: os olhos acendem em branco, a pálpebra fecha (apaga de cima para baixo) e o C3 dorme até o botão
void powerOff() {
  Serial.println("desligando");
  netShutdown = true;  // a task da rede avisa "offline" no MQTT durante a animação
  play(SND_OFF);
  fillAll(rgb(WHITE, 1));
  wait(120);
  for (int row = 0; row < EYE_PIXELS; row++) {
    setRow(row, 0);
    wait(150);
  }
  fillAll(0);
  wait(250);
  buzz(0);
  while (digitalRead(BUTTON_PIN) == LOW) delay(10);  // soltar antes de dormir, senão acorda na hora
  sleepNow();
}

void readBattery() {
  uint32_t sum = 0;
  for (int i = 0; i < 8; i++) sum += analogReadMilliVolts(BATTERY_PIN);
  batteryMv = sum / 8 * 2;  // divisor 1:1
  // shortcut: curva linear de LiPo entre 3,3 V e 4,15 V; troque por uma tabela se a porcentagem incomodar
  batteryPct = batteryMv < 2500 ? -1 : constrain(map(batteryMv, LOW_BATTERY_MV, 4150, 0, 100), 0, 100);
}

void checkBattery() {
  static int lowReadings = 0;
  int before = batteryPct;
  readBattery();
  lowReadings = batteryPct >= 0 && batteryMv < LOW_BATTERY_MV ? lowReadings + 1 : 0;
  if (lowReadings >= 3) powerOff();  // três leituras seguidas, para não desligar por um pico
  if (batteryPct != before) publishStatus();
}

void checkButton(uint32_t now) {
  static uint32_t downAt = 0;
  bool down = digitalRead(BUTTON_PIN) == LOW;
  if (down && !downAt) downAt = now | 1;
  if (down && now - downAt >= HOLD_MS) powerOff();
  if (!down && downAt) {
    if (now - downAt > 30) {  // toque curto: para a música e volta ao repouso
      stopMusic();
      setState(IDLE);
    }
    downAt = 0;
  }
}

// ---------------- Comandos ----------------
// " Hz ms Hz ms ...": uma nota inválida para aqui, e o "tune N" acusa porque a contagem não bate
void addNotes(const char *p) {
  while (tuneCount < TUNE_MAX) {
    char *end;
    long hz = strtol(p, &end, 10);
    if (end == p) return;
    p = end;
    long ms = strtol(p, &end, 10);
    if (end == p || ms < 1 || ms > 60000 || (hz && (hz < 50 || hz > 5000))) return;
    p = end;
    tune[tuneCount++] = {uint16_t(hz), uint16_t(ms)};
    tune[tuneCount] = {0, 0};
  }
}

// wifi ssid|pass V, mqtt host|user|pass V e wifi + V (continua o último campo: um comando tem até 31 bytes)
const char *const NET_FIELDS[] = {"wifi ssid ", "wifi pass ", "mqtt host ", "mqtt user ", "mqtt pass "};

void netCommand(const String &cmd) {
  String rest = cmd.substring(5);
  if (cmd.startsWith("wifi ") && (rest == "on" || rest == "off" || rest == "forget")) {
    if (rest == "forget") staged = {};
    staged.on = rest == "on";
    editing = nullptr;
    prefs.putBytes("net", &staged, sizeof staged);
    xQueueOverwrite(netQ, &staged);
    Serial.printf("wifi: %s\n", rest.c_str());  // nunca as senhas
    return publishStatus();
  }
  char *fields[] = {staged.ssid, staged.pass, staged.host, staged.user, staged.mpass};
  size_t caps[] = {sizeof staged.ssid, sizeof staged.pass, sizeof staged.host, sizeof staged.user, sizeof staged.mpass};
  const char *value = nullptr;
  for (int i = 0; i < 5; i++) {
    if (cmd.startsWith(NET_FIELDS[i])) {
      editing = fields[i];
      editingCap = caps[i];
      editing[0] = 0;
      value = cmd.c_str() + strlen(NET_FIELDS[i]);
    }
  }
  if (!value && rest.startsWith("+ ") && editing) value = cmd.c_str() + 7;
  if (!value) {
    Serial.println("wifi inválido");
    return;
  }
  if (strlen(editing) + strlen(value) >= editingCap) {
    editing[0] = 0;
    editing = nullptr;
    Serial.println("wifi: valor longo demais");
    return;
  }
  strcat(editing, value);
}

void handle(String cmd) {
  if (cmd.startsWith("wifi ") || cmd.startsWith("mqtt ")) return netCommand(cmd);  // sem trim: SSID e senhas
  cmd.trim();
  cmd.toLowerCase();
  if (!cmd.length()) return;
  int sp = cmd.indexOf(' ');
  String name = sp < 0 ? cmd : cmd.substring(0, sp);
  long arg = sp > 0 && isDigit(cmd[sp + 1]) ? cmd.substring(sp + 1).toInt() : -1;

  for (int s = 0; s < STATE_COUNT; s++) {
    if (name == STATE_NAMES[s]) return setState((State)s);
  }
  if (name == "vol" && arg >= 0) {
    volume = min(arg, 100L);
    prefs.putUChar("vol", volume);
    if (!music) play(SND_BEEP);
  } else if (name == "bri" && arg >= 0) {
    brightness = constrain(arg, 5L, 100L);
    prefs.putUChar("bri", brightness);
    applyBrightness();
  } else if (name == "flip" && arg >= 0) {  // flip N: 0 a 3, os olhos montados de ponta-cabeça
    flip = arg & 3;
    prefs.putUChar("flip", flip);
    eyeTestEnd = millis() + 2000;
  } else if (name == "color") {  // color RRGGBB RRGGBB: cima e embaixo, nos dois olhos, até o próximo estado
    char *end;
    custom[0] = strtoul(cmd.length() > 6 ? cmd.c_str() + 6 : "", &end, 16);  // "color" sozinho não lê além do fim
    custom[1] = strtoul(end, nullptr, 16);
    showCustom = true;
    return;
  } else if (name == "look") {  // look ESTADO N RRGGBB [RRGGBB], ou look ESTADO reset: guardado na flash
    char st[10] = "";
    int anim = -1;
    unsigned a = 0, b = 0;
    int n = sscanf(cmd.c_str() + 4, "%9s %d %x %x", st, &anim, &a, &b);
    int s = 0;
    while (s < STATE_COUNT && strcmp(st, STATE_NAMES[s])) s++;
    char key[6];
    snprintf(key, sizeof key, "look%d", s);
    if (s < STATE_COUNT && cmd.endsWith(" reset")) {
      looks[s] = DEFAULT_LOOKS[s];
      prefs.remove(key);
    } else if (s < STATE_COUNT && n >= 2 && anim >= 0 && anim < ANIM_COUNT && (n >= 3 || anim == APAGADO)) {
      if (n < 4) b = a;
      looks[s] = {uint8_t(anim), {uint8_t(a >> 16), uint8_t(a >> 8), uint8_t(a)}, {uint8_t(b >> 16), uint8_t(b >> 8), uint8_t(b)}};
      prefs.putBytes(key, &looks[s], sizeof(Look));
    } else {
      Serial.printf("look inválido: %s\n", cmd.c_str());
    }
    return;
  } else if (name == "sound") {  // sound SLOT N, sound SLOT tune N (a música enviada) ou sound SLOT reset: na flash
    char sl[10] = "", how[6] = "";
    int n = -1;
    sscanf(cmd.c_str() + 5, "%9s %5s %d", sl, how, &n);
    int s = 0;
    while (s < SLOT_COUNT && strcmp(sl, SLOT_NAMES[s])) s++;
    char key[5];
    snprintf(key, sizeof key, "snd%d", s);
    int pick = isDigit(how[0]) ? atoi(how) : -1;
    if (s < SLOT_COUNT && !strcmp(how, "reset")) {
      sounds[s] = SOUNDS[DEFAULT_SOUNDS[s]];
      prefs.remove(key);
    } else if (s < SLOT_COUNT && pick >= 0 && pick < SOUND_COUNT) {
      sounds[s] = SOUNDS[pick];
      uint8_t b = pick;
      prefs.putBytes(key, &b, 1);
    } else if (s < SLOT_COUNT && !strcmp(how, "tune") && n == tuneCount && n >= 1 && n <= SOUND_MAX) {
      memcpy(melodies[s], tune, (n + 1) * sizeof(Note));  // com o {0, 0} do fim
      sounds[s] = melodies[s];
      if (!prefs.putBytes(key, melodies[s], n * sizeof(Note))) Serial.println("sem espaço na flash: o som vale até desligar");
    } else {
      Serial.printf("sound inválido: %s\n", cmd.c_str());
    }
    return;
  } else if (name == "remind") {  // remind MIN VEZES (1 a 60 min, 0 a 10 vezes; 0 desliga) ou remind reset: na flash
    int m = -1, v = -1;
    if (cmd == "remind reset") {
      m = REMIND_DEFAULT_MIN;
      v = REMIND_DEFAULT_MAX;
    } else if (sscanf(cmd.c_str() + 6, "%d %d", &m, &v) != 2 || m < 1 || m > 60 || v < 0 || v > 10) {
      Serial.printf("remind inválido: %s\n", cmd.c_str());
      return;
    }
    remindMin = m;
    remindMax = v;
    prefs.putUChar("rmin", remindMin);
    prefs.putUChar("rmax", remindMax);
  } else if (name == "music") {  // music N (1 a SONG_COUNT); sem número, a primeira
    if (arg < 0) arg = 1;
    if (arg >= 1 && arg <= SONG_COUNT) playMusic(SONG_LIST[arg - 1]);
    return;
  } else if (name == "new") {  // new, as notas em um ou mais "+ Hz ms Hz ms ...", e tune N toca se chegaram as N
    stopMusic();
    tuneCount = 0;
    return;
  } else if (name == "+") {
    addNotes(cmd.c_str() + 1);
    return;
  } else if (name == "tune") {
    if (tuneCount && arg == tuneCount) {
      playMusic(tune);
    } else {
      Serial.printf("música incompleta: %d notas\n", tuneCount);
      play(SND_ERROR);
    }
    return;
  } else if (name == "off") {
    return powerOff();
  } else if (name == "status") {
    Serial.println(statusJson());
    return;
  } else if (name == "pair") {  // id e chave no status local por 10 s, para o portal ligar o Companion à conta
    pairUntil = millis() | 1;
  } else if (name == "unpair") {
    pairUntil = 0;
  } else {
    Serial.printf("comando desconhecido: %s\n", cmd.c_str());
    return;
  }
  publishStatus();
}

// ---------------- Internet (task da rede) ----------------
// Cada mensagem em companion/<id>/cmd é "<contador> <HMAC> <comando>": o HMAC-SHA256 com a chave do aparelho de
// "<contador> <comando>", os 16 primeiros bytes em hexadecimal (signCommand em shared/protocol.ts). Só vale com o
// contador maior que o último aceito, guardado na flash: todos os Companions usam o mesmo usuário do broker, então quem
// ouvir uma mensagem não consegue repeti-la nem forjar outra.
Preferences netPrefs;  // outra instância: a task da rede não divide a do loop
uint64_t lastCounter = 0;

void onMqtt(char *, byte *payload, unsigned len) {
  char msg[96];
  if (len >= sizeof msg) return;
  memcpy(msg, payload, len);
  msg[len] = 0;
  char *sp1 = strchr(msg, ' ');
  char *sp2 = sp1 ? strchr(sp1 + 1, ' ') : nullptr;
  if (!sp2 || sp2 - sp1 != 33 || strlen(sp2 + 1) > 31) return;
  uint64_t counter = strtoull(msg, nullptr, 10);
  // o que foi assinado: "<contador> <comando>"
  char signedText[64];
  snprintf(signedText, sizeof signedText, "%.*s %s", int(sp1 - msg), msg, sp2 + 1);
  uint8_t mac[32];
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), deviceKey, 32, (const uint8_t *)signedText,
                  strlen(signedText), mac);
  char expected[33];
  hexOf(mac, 16, expected);
  uint8_t diff = 0;
  for (int i = 0; i < 32; i++) diff |= expected[i] ^ sp1[1 + i];  // tempo constante
  if (diff || counter <= lastCounter) {
    Serial.println("mqtt: comando recusado");
    return;
  }
  lastCounter = counter;
  netPrefs.putULong64("ctr", counter);
  Line line = {};
  strncpy(line.text, sp2 + 1, sizeof line.text - 1);
  // a configuração da rede e o pair só pela USB ou pelo BLE, perto do Companion
  if (!strncmp(line.text, "wifi", 4) || !strncmp(line.text, "mqtt", 4) || !strncmp(line.text, "pair", 4)) return;
  xQueueSend(inbox, &line, pdMS_TO_TICKS(200));  // uma música chega em rajada: espera o loop esvaziar a fila
}

void netTask(void *) {
  NetConfig cfg = {};
  WiFiClientSecure tls;
  tls.setCACert(ROOT_CA);
  tls.setHandshakeTimeout(15);
  PubSubClient mqtt(tls);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(60);
  mqtt.setSocketTimeout(10);
  mqtt.setCallback(onMqtt);
  netPrefs.begin("companion");
  lastCounter = netPrefs.getULong64("ctr", 0);
  String cmdTopic = String("companion/") + deviceId + "/cmd", statusTopic = String("companion/") + deviceId + "/status";
  uint32_t retryAt = 0, backoff = 2000, wifiSince = 0;
  char published[48] = "";
  for (;;) {
    uint32_t now = millis();
    if (xQueueReceive(netQ, &cfg, 0)) {  // configuração nova: começa do zero
      if (mqtt.connected()) mqtt.publish(statusTopic.c_str(), "offline", true);
      mqtt.disconnect();
      WiFi.disconnect(true);
      netState = NET_OFF;
      if (cfg.on && cfg.ssid[0]) {
        WiFi.mode(WIFI_STA);
        WiFi.begin(cfg.ssid, cfg.pass);
        wifiSince = now;
      }
      retryAt = 0;
      backoff = 2000;
    }
    if (netShutdown) {
      if (mqtt.connected()) mqtt.publish(statusTopic.c_str(), "offline", true);
      mqtt.disconnect();
      vTaskDelete(nullptr);
    }
    if (!cfg.on || !cfg.ssid[0]) {
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }
    if (WiFi.status() != WL_CONNECTED) {
      netState = NET_OFF;
      if (now - wifiSince > 30000) {  // senha errada ou roteador fora: tenta de novo a cada 30 s
        WiFi.disconnect();
        WiFi.begin(cfg.ssid, cfg.pass);
        wifiSince = now;
      }
      vTaskDelay(pdMS_TO_TICKS(200));
      continue;
    }
    wifiSince = now;
    rssi = WiFi.RSSI();
    if (!mqtt.connected()) {
      netState = NET_WIFI;
      if (cfg.host[0] && (int32_t)(now - retryAt) >= 0) {
        mqtt.setServer(cfg.host, 8883);
        if (mqtt.connect(deviceId, cfg.user, cfg.mpass, statusTopic.c_str(), 1, true, "offline")) {
          mqtt.subscribe(cmdTopic.c_str(), 1);
          published[0] = 0;
          backoff = 2000;
          Serial.printf("mqtt: conectado, memória livre %u\n", ESP.getFreeHeap());
        } else {
          Serial.printf("mqtt: falhou (%d), de novo em %u s\n", mqtt.state(), backoff / 1000);
          retryAt = millis() + backoff;
          backoff = min<uint32_t>(backoff * 2, 60000);
        }
      }
      vTaskDelay(pdMS_TO_TICKS(100));
      continue;
    }
    netState = NET_MQTT;
    mqtt.loop();
    // Publica o status (retido) quando muda o que importa: estado, volume, brilho, olhos, bateria de 10 em 10%
    char now_[48];
    snprintf(now_, sizeof now_, "%d %d %d %d %d", state, volume, brightness, flip, batteryPct < 0 ? -1 : batteryPct / 10);
    if (strcmp(now_, published) && mqtt.publish(statusTopic.c_str(), statusJson(false).c_str(), true)) strcpy(published, now_);
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

// ---------------- BLE ----------------
class CommandWrite : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    Line line = {};
    strncpy(line.text, c->getValue().c_str(), sizeof line.text - 1);
    xQueueSend(inbox, &line, 0);
  }
};

class Connections : public BLEServerCallbacks {
  // continua anunciando: o plugin e o portal podem ficar conectados ao mesmo tempo
  void onConnect(BLEServer *) override { BLEDevice::startAdvertising(); }
  void onDisconnect(BLEServer *) override { BLEDevice::startAdvertising(); }
};

void startBle() {
  BLEDevice::init(BLE_NAME);
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new Connections());
  BLEService *service = server->createService(SERVICE_UUID);
  BLECharacteristic *command = service->createCharacteristic(
      COMMAND_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  command->setCallbacks(new CommandWrite());
  statusChar = service->createCharacteristic(STATUS_UUID,
                                             BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  statusChar->addDescriptor(new BLE2902());
  statusChar->setValue(statusJson().c_str());
  service->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

// ---------------- Setup e loop ----------------
void setup() {
  Serial.begin(115200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_GPIO) {
    // acordou pelo botão: só liga se ele continuar apertado (um esbarrão não liga)
    uint32_t start = millis();
    while (digitalRead(BUTTON_PIN) == LOW && millis() - start < HOLD_MS) delay(5);
    if (digitalRead(BUTTON_PIN) == HIGH) sleepNow();
  }

  pinMode(LED_EN_PIN, OUTPUT);
  digitalWrite(LED_EN_PIN, HIGH);
  ledcAttach(BUZZER_PIN, 1000, 8);
  ledcWrite(BUZZER_PIN, 0);
  prefs.begin("companion");
  volume = prefs.getUChar("vol", volume);
  brightness = prefs.getUChar("bri", brightness);
  flip = prefs.getUChar("flip", flip);
  remindMin = constrain(prefs.getUChar("rmin", remindMin), 1, 60);
  remindMax = min(prefs.getUChar("rmax", remindMax), (uint8_t)10);
  for (int s = 0; s < STATE_COUNT; s++) {
    char key[6];
    snprintf(key, sizeof key, "look%d", s);
    if (prefs.getBytes(key, &looks[s], sizeof(Look)) != sizeof(Look) || looks[s].anim >= ANIM_COUNT)
      looks[s] = DEFAULT_LOOKS[s];
  }
  for (int s = 0; s < SLOT_COUNT; s++) {  // 1 byte: um som de fábrica; mais: as notas da melodia
    char key[5];
    snprintf(key, sizeof key, "snd%d", s);
    size_t len = prefs.isKey(key) ? prefs.getBytesLength(key) : 0;
    uint8_t pick = DEFAULT_SOUNDS[s];
    if (len == 1) prefs.getBytes(key, &pick, 1);
    sounds[s] = SOUNDS[pick < SOUND_COUNT ? pick : DEFAULT_SOUNDS[s]];
    if (len >= sizeof(Note) && len <= SOUND_MAX * sizeof(Note) && len % sizeof(Note) == 0) {
      prefs.getBytes(key, melodies[s], len);
      melodies[s][len / sizeof(Note)] = {0, 0};
      sounds[s] = melodies[s];
    }
  }
  for (auto &eye : eyes) eye.begin();
  applyBrightness();

  inbox = xQueueCreate(8, sizeof(Line));
  netQ = xQueueCreate(1, sizeof(NetConfig));
  readBattery();
  startBle();
  // Identidade para a internet, criada no primeiro boot (depois do BLE: com o rádio ligado, o esp_fill_random é
  // aleatório de verdade)
  uint8_t id[16];
  if (prefs.getBytes("id", id, 16) != 16 || prefs.getBytes("key", deviceKey, 32) != 32) {
    esp_fill_random(id, 16);
    esp_fill_random(deviceKey, 32);
    prefs.putBytes("id", id, 16);
    prefs.putBytes("key", deviceKey, 32);
  }
  hexOf(id, 16, deviceId);
  if (prefs.getBytes("net", &staged, sizeof staged) != sizeof staged) staged = {};
  if (staged.on) xQueueOverwrite(netQ, &staged);
  xTaskCreate(netTask, "net", 8192, nullptr, 1, nullptr);

  bootAnimation();
  while (digitalRead(BUTTON_PIN) == LOW) delay(10);  // o mesmo aperto que ligou não desliga
  publishStatus();
}

// Esperando por você (pronto, dúvida ou erro) há muito tempo: dá um sinal de vida
void remind(uint32_t now) {
  if (state == IDLE || state == THINKING || music || reminders >= remindMax) return;
  if (now - stateSince < remindMin * 60000UL * (reminders + 1)) return;
  reminders++;
  if (sounds[HERE]) play(sounds[HERE]);
}

void loop() {
  uint32_t now = millis();
  Line line;
  while (xQueueReceive(inbox, &line, 0)) handle(line.text);
  readSerial();
  checkButton(now);
  soundTick(now);
  remind(now);

  static uint32_t lastFrame = 0, lastBattery = 0;
  if (now - lastFrame >= 20) {
    lastFrame = now;
    showFrame(now);
  }
  if (now - lastBattery >= 10000) {
    lastBattery = now;
    checkBattery();
  }
  static uint8_t lastNet = NET_OFF;
  if (netState != lastNet) {  // o painel mostra se o Wi-Fi e a internet estão de pé
    lastNet = netState;
    publishStatus();
  }
  if (pairUntil && millis() - pairUntil > 10000) {  // a chave sai do status
    pairUntil = 0;
    publishStatus();
  }
}
