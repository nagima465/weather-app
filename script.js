"use strict";

// ====== Настройки ======
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";
const HISTORY_KEY = "skynow-history";
const UNIT_KEY = "skynow-unit";
const HISTORY_LIMIT = 6;
const REQUEST_TIMEOUT = 10000; // 10 секунд

// Коды погоды WMO -> описание и значок
const WEATHER_CODES = {
  0: ["Ясно", "☀️"], 1: ["Почти ясно", "🌤️"], 2: ["Переменная облачность", "⛅"], 3: ["Пасмурно", "☁️"],
  45: ["Туман", "🌫️"], 48: ["Изморозь", "🌫️"],
  51: ["Лёгкая морось", "🌦️"], 53: ["Морось", "🌦️"], 55: ["Сильная морось", "🌧️"],
  61: ["Небольшой дождь", "🌦️"], 63: ["Дождь", "🌧️"], 65: ["Сильный дождь", "🌧️"],
  71: ["Небольшой снег", "🌨️"], 73: ["Снег", "❄️"], 75: ["Сильный снег", "❄️"], 77: ["Снежная крупа", "❄️"],
  80: ["Ливень", "🌧️"], 81: ["Сильный ливень", "🌧️"], 82: ["Очень сильный ливень", "⛈️"],
  85: ["Снегопад", "🌨️"], 86: ["Сильный снегопад", "🌨️"],
  95: ["Гроза", "⛈️"], 96: ["Гроза с градом", "⛈️"], 99: ["Сильная гроза с градом", "⛈️"],
};

// ====== Элементы ======
const form = document.getElementById("searchForm");
const cityInput = document.getElementById("cityInput");
const inputError = document.getElementById("inputError");
const searchBtn = document.getElementById("searchBtn");
const geoBtn = document.getElementById("geoBtn");
const unitBtn = document.getElementById("unitBtn");
const apiStatusEl = document.getElementById("apiStatus");
const statusBox = document.getElementById("status");
const currentBox = document.getElementById("current");
const placeEl = document.getElementById("place");
const descEl = document.getElementById("desc");
const iconEl = document.getElementById("icon");
const tempEl = document.getElementById("temp");
const feelsEl = document.getElementById("feels");
const humidityEl = document.getElementById("humidity");
const windEl = document.getElementById("wind");
const copyBtn = document.getElementById("copyBtn");
const forecastBox = document.getElementById("forecastBox");
const forecastEl = document.getElementById("forecast");
const historyList = document.getElementById("historyList");
const historyEmpty = document.getElementById("historyEmpty");
const clearHistoryBtn = document.getElementById("clearHistory");

let unit = "C";          // "C" или "F"
let lastData = null;     // последние полученные данные

// ====== Вспомогательные функции ======
function describe(code) {
  return WEATHER_CODES[code] || ["Нет данных", "❔"];
}

function toUnit(celsius) {
  const value = unit === "C" ? celsius : celsius * 9 / 5 + 32;
  return Math.round(value) + "°" + unit;
}

function showStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle("error", isError);
  statusBox.hidden = !message;
}

function showApiStatus(connected) {
  apiStatusEl.textContent = connected ? "API connected" : "API unavailable";
  apiStatusEl.classList.toggle("ok", connected);
  apiStatusEl.classList.toggle("bad", !connected);
}

// Проверка названия города: строка -> чистая строка (typeof / trim / Boolean)
function validateCity(raw) {
  const text = String(raw).trim();
  if (!text) return { ok: false, message: "Введите название города" };
  if (text.length < 2) return { ok: false, message: "Название слишком короткое" };
  if (/^\d+$/.test(text)) return { ok: false, message: "Город не может состоять из одних цифр" };
  return { ok: true, value: text };
}

// ====== Работа с API ======
async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 429) {
      const err = new Error("429");
      err.code = "TOO_MANY";
      throw err;
    }
    if (!response.ok) throw new Error("ошибка " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function getErrorMessage(error) {
  if (error.name === "AbortError") return "API не отвечает (прошло 10 секунд).";
  if (error.code === "TOO_MANY") return "Слишком много запросов. Подождите минуту.";
  if (error.code === "NOT_FOUND") return "Город не найден. Проверьте название.";
  if (error.code === "EMPTY") return "API вернул пустой результат.";
  if (!navigator.onLine) return "Нет интернета. Проверьте подключение.";
  return "Не удалось получить погоду (" + error.message + ").";
}

async function findCity(name) {
  const url = `${GEO_URL}?name=${encodeURIComponent(name)}&count=1&language=ru`;
  const data = await fetchJson(url);
  if (!data.results || data.results.length === 0) {
    const err = new Error("not found");
    err.code = "NOT_FOUND";
    throw err;
  }
  const c = data.results[0];
  return { name: c.name, country: c.country || "", lat: c.latitude, lon: c.longitude };
}

async function getWeather(lat, lon) {
  const params = "current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5";
  const data = await fetchJson(`${WEATHER_URL}?latitude=${lat}&longitude=${lon}&${params}`);
  if (!data.current || !data.daily || !data.daily.time || data.daily.time.length === 0) {
    const err = new Error("empty");
    err.code = "EMPTY";
    throw err;
  }
  return data;
}

// ====== Отображение ======
function render() {
  if (!lastData) return;
  const { place, weather } = lastData;
  const cur = weather.current;
  const [text, icon] = describe(cur.weather_code);

  placeEl.textContent = place.country ? `${place.name}, ${place.country}` : place.name;
  descEl.textContent = text;
  iconEl.textContent = icon;
  tempEl.textContent = toUnit(cur.temperature_2m);
  feelsEl.textContent = toUnit(cur.apparent_temperature);
  humidityEl.textContent = cur.relative_humidity_2m + "%";
  windEl.textContent = Math.round(cur.wind_speed_10m) + " км/ч";
  currentBox.hidden = false;

  forecastEl.innerHTML = "";
  weather.daily.time.forEach((date, i) => {
    const day = new Date(date + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "short" });
    const [, dayIcon] = describe(weather.daily.weather_code[i]);
    const li = document.createElement("li");
    li.innerHTML = `<span class="day">${day}</span><span class="ico">${dayIcon}</span>
      <span class="range">${toUnit(weather.daily.temperature_2m_max[i])} <small>/ ${toUnit(weather.daily.temperature_2m_min[i])}</small></span>`;
    forecastEl.appendChild(li);
  });
  forecastBox.hidden = false;
}

async function showCity(place) {
  searchBtn.disabled = true;
  showStatus("Загружаю погоду…");
  try {
    const weather = await getWeather(place.lat, place.lon);
    lastData = { place, weather };
    showApiStatus(true);
    showStatus("");
    render();
    saveHistory(place);
    renderHistory();
  } catch (error) {
    console.warn("API error:", error);
    showApiStatus(error.code === "NOT_FOUND");
    showStatus(getErrorMessage(error), true);
  } finally {
    searchBtn.disabled = false;
  }
}

async function searchCity(name) {
  const check = validateCity(name);
  cityInput.classList.toggle("invalid", !check.ok);
  inputError.hidden = check.ok;
  if (!check.ok) {
    inputError.textContent = check.message;
    return;
  }
  searchBtn.disabled = true;
  showStatus("Ищу город…");
  try {
    const place = await findCity(check.value);
    await showCity(place);
  } catch (error) {
    console.warn("API error:", error);
    showApiStatus(error.code === "NOT_FOUND");
    showStatus(getErrorMessage(error), true);
    searchBtn.disabled = false;
  }
}

// ====== История и настройки (localStorage в try/catch) ======
function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveHistory(place) {
  const list = loadHistory().filter((p) => p.name !== place.name);
  list.unshift(place);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_LIMIT)));
  } catch (e) { /* недоступно — не страшно */ }
}

function renderHistory() {
  const list = loadHistory();
  historyList.innerHTML = "";
  historyEmpty.hidden = list.length > 0;
  list.forEach((place) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = place.name;
    btn.addEventListener("click", () => showCity(place));
    li.appendChild(btn);
    historyList.appendChild(li);
  });
}

function loadUnit() {
  try {
    return localStorage.getItem(UNIT_KEY) === "F" ? "F" : "C";
  } catch (e) {
    return "C";
  }
}

// ====== События ======
form.addEventListener("submit", (event) => {
  event.preventDefault();
  searchCity(cityInput.value);
});

unitBtn.addEventListener("click", () => {
  unit = unit === "C" ? "F" : "C";
  unitBtn.textContent = "°" + unit;
  try { localStorage.setItem(UNIT_KEY, unit); } catch (e) { /* игнорируем */ }
  render();
});

geoBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showStatus("Ваш браузер не поддерживает геолокацию.", true);
    return;
  }
  showStatus("Определяю местоположение…");
  navigator.geolocation.getCurrentPosition(
    (pos) => showCity({ name: "Моё местоположение", country: "", lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => showStatus("Не удалось определить местоположение. Введите город вручную.", true),
    { timeout: 10000 }
  );
});

clearHistoryBtn.addEventListener("click", () => {
  try { localStorage.removeItem(HISTORY_KEY); } catch (e) { /* игнорируем */ }
  renderHistory();
});

copyBtn.addEventListener("click", async () => {
  if (!lastData) return;
  const text = `${placeEl.textContent}: ${tempEl.textContent}, ${descEl.textContent}`;
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = "Скопировано ✓";
  } catch (e) {
    copyBtn.textContent = "Не удалось скопировать";
  }
  setTimeout(() => { copyBtn.textContent = "Скопировать сводку"; }, 1800);
});

// ====== Запуск ======
async function init() {
  unit = loadUnit();
  unitBtn.textContent = "°" + unit;
  renderHistory();
  showApiStatus(navigator.onLine);
  const last = loadHistory()[0];
  if (last) await showCity(last);
  else await searchCity("Бишкек");
}

init();
