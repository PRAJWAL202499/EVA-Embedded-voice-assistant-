#include <WiFi.h>
#include <HTTPClient.h>
#include <driver/i2s.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

// --- Config ---
const char* ssid = "PRAJWAL";
const char* password = "Prajwal@200";
const char* serverUrl = "http://10.57.196.25:3000/process-audio";

#define BUTTON_PIN 13
#define I2S_WS 15
#define I2S_SD 32
#define I2S_SCK 14
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

// Animation Variables
unsigned long lastBlink = 0;
bool isBlinking = false;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);

  // Initialize Display
  if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { 
    Serial.println(F("SSD1306 allocation failed"));
    for(;;);
  }

  // Boot Sequence: Hi I'm EVA
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(20, 15);
  display.println("Hi, I'm");
  display.setTextSize(3);
  display.setCursor(35, 35);
  display.println("EVA");
  display.display();
  delay(2500);

  // WiFi Connection
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setCursor(0, 25);
    display.print("Connecting WiFi...");
    display.display();
    delay(500);
  }

  // I2S Setup
  i2s_config_t i2s_config = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = 16000,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = 0,
    .dma_buf_count = 8,
    .dma_buf_len = 1024
  };
  i2s_pin_config_t pin_config = {
    .bck_io_num = I2S_SCK,
    .ws_io_num = I2S_WS,
    .data_out_num = I2S_PIN_NO_CHANGE,
    .data_in_num = I2S_SD
  };
  i2s_driver_install(I2S_NUM_0, &i2s_config, 0, NULL);
  i2s_set_pin(I2S_NUM_0, &pin_config);
}

void drawEyes(bool open) {
  display.clearDisplay();
  if (open) {
    display.fillRoundRect(35, 20, 18, 25, 4, SSD1306_WHITE); // Left
    display.fillRoundRect(75, 20, 18, 25, 4, SSD1306_WHITE); // Right
  } else {
    display.fillRoundRect(35, 30, 18, 6, 2, SSD1306_WHITE);
    display.fillRoundRect(75, 30, 18, 6, 2, SSD1306_WHITE);
  }
  display.display();
}

void loop() {
  // 1. Idle Animation (Blink)
  if (digitalRead(BUTTON_PIN) == HIGH) {
    if (millis() - lastBlink > 4000) {
      drawEyes(false); delay(150); drawEyes(true);
      lastBlink = millis();
    } else {
      drawEyes(true);
    }
  }

  // 2. Trigger Recording
  if (digitalRead(BUTTON_PIN) == LOW) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setCursor(35, 55);
    display.println("LISTENING...");
    display.fillCircle(44, 25, 10, SSD1306_WHITE); // Listening Eyes
    display.fillCircle(84, 25, 10, SSD1306_WHITE);
    display.display();

    HTTPClient http;
    http.begin(serverUrl);
    http.addHeader("Content-Type", "application/octet-stream");
    http.addHeader("X-Stream-Mode", "active");
    http.setReuse(true);

    while (digitalRead(BUTTON_PIN) == LOW) {
      int16_t buffer[1024];
      size_t bytes_read;
      i2s_read(I2S_NUM_0, &buffer, sizeof(buffer), &bytes_read, portMAX_DELAY);
      if (bytes_read > 0) http.POST((uint8_t*)buffer, bytes_read);
    }
    http.end();
    
    // 3. Process AI Response
    triggerProcessing();
  }
}

void triggerProcessing() {
  display.clearDisplay();
  display.setCursor(30, 30);
  display.println("THINKING...");
  display.display();

  HTTPClient http;
  http.begin(serverUrl);
  http.addHeader("X-Stream-Mode", "end");
  http.addHeader("Content-Type", "application/octet-stream");
  http.setTimeout(15000);

  int httpCode = http.POST("END");
  if (httpCode == 200) {
    String payload = http.getString();
    StaticJsonDocument<512> doc;
    deserializeJson(doc, payload);
    const char* aiReply = doc["ai"];

    display.clearDisplay();
    display.setTextSize(1);
    display.setCursor(0, 10);
    display.println(aiReply);
    display.display();
    delay(7000); // Show reply for 7 seconds
  }
  http.end();
}