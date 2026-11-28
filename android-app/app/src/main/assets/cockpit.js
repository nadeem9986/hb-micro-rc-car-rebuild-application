(function () {
  "use strict";

  var Native = window.MicroDriftNative || null;

  var CARS = [
    { id: "r35", label: "Apex GT Silver", chassis: "car-r35", img: "car_r35.png" },
    { id: "r35_blue", label: "Apex GT Blue", chassis: "car-r35", img: "car_r35_blue.png" },
    { id: "r34", label: "Skyline Coupe Blue", chassis: "car-r34", img: "car_r34.png" },
    { id: "r34_silver", label: "Skyline Coupe Silver", chassis: "car-r34", img: "car_r34_silver.png" },
    { id: "demon", label: "Muscle V8 Red", chassis: "car-demon", img: "car_demon.png" },
    { id: "demon_gold", label: "Muscle V8 Gold", chassis: "car-demon", img: "car_demon_gold.png" },
    { id: "demon_green", label: "Muscle V8 Green", chassis: "car-demon", img: "car_demon_green.png" }
  ];

  var state = {
    bleConnected: false,
    bleName: "",
    speedA: 127,
    speedB: 127,
    lightState: 0, // 0 All, 1 Blink, 2 Tail, 3 Head, 4 Off
    lightMode: "0",
    cruiseMode: "0",
    isCruiseOn: false,
    speedLevel: 3, // 1 Low, 2 Med, 3 High
    speedMode: "00",
    isGyro: false,
    isSwap: false,
    carModel: "r35",
    analogMode: true,
    throttleCap: 1,
    invertThrottle: false,
    invertSteering: false,
    gyroInvert: false,
    gyroRotate: 0,
    devices: []
  };

  var orderTimer = null;
  var lightPulseTimer = null;
  var lightGapTimer = null;
  var cruisePulseTimer = null;
  var cruiseGapTimer = null;
  var toastTimer = null;

  var el = {
    btnBle: document.getElementById("btn-ble"),
    bleLabel: document.getElementById("ble-label"),
    btnLight: document.getElementById("btn-light"),
    btnCruise: document.getElementById("btn-cruise"),
    btnSpeed: document.getElementById("btn-speed"),
    btnMode: document.getElementById("btn-mode"),
    btnSwap: document.getElementById("btn-swap"),
    btnTune: document.getElementById("btn-tune"),
    btnHelp: document.getElementById("btn-help"),
    btnExit: document.getElementById("btn-exit"),
    leftCard: document.getElementById("left-card"),
    rightCard: document.getElementById("right-card"),
    arena: document.getElementById("car-arena"),
    canvas: document.getElementById("road-canvas"),
    carWrap: document.getElementById("car-wrap"),
    carImg: document.getElementById("car-img"),
    wheelFl: document.getElementById("wheel-fl"),
    wheelFr: document.getElementById("wheel-fr"),
    beamL: document.getElementById("beam-l"),
    beamR: document.getElementById("beam-r"),
    hlL: document.getElementById("hl-l"),
    hlR: document.getElementById("hl-r"),
    tlL: document.getElementById("tl-l"),
    tlR: document.getElementById("tl-r"),
    tlBar: document.getElementById("tl-bar"),
    tailGlow: document.getElementById("tail-glow"),
    modalBle: document.getElementById("modal-ble"),
    deviceList: document.getElementById("device-list"),
    deviceEmpty: document.getElementById("device-empty"),
    btnScan: document.getElementById("btn-scan"),
    btnBleClose: document.getElementById("btn-ble-close"),
    modalTune: document.getElementById("modal-tune"),
    carChips: document.getElementById("car-chips"),
    btnAnalog: document.getElementById("btn-analog"),
    btnCap: document.getElementById("btn-cap"),
    btnInvThr: document.getElementById("btn-inv-thr"),
    btnInvStr: document.getElementById("btn-inv-str"),
    btnTuneClose: document.getElementById("btn-tune-close"),
    btnResetTune: document.getElementById("btn-reset-tune"),
    btnDoneTune: document.getElementById("btn-done-tune"),
    screenPrivacy: document.getElementById("screen-privacy"),
    btnPrivBack: document.getElementById("btn-priv-back"),
    modalConfirm: document.getElementById("modal-confirm"),
    confirmTitle: document.getElementById("confirm-title"),
    confirmMsg: document.getElementById("confirm-msg"),
    btnConfirmOk: document.getElementById("btn-confirm-ok"),
    btnConfirmCancel: document.getElementById("btn-confirm-cancel"),
    toastBox: document.getElementById("toast-box")
  };

  function loadPrefs() {
    try {
      var a = localStorage.getItem("md_analog");
      if (a !== null) state.analogMode = a === "1";
      var cap = Number(localStorage.getItem("md_cap"));
      if (cap === 1 || cap === 0.75 || cap === 0.5) state.throttleCap = cap;
      state.invertThrottle = localStorage.getItem("md_inv_t") === "1";
      state.invertSteering = localStorage.getItem("md_inv_s") === "1";
      var car = localStorage.getItem("md_car");
      if (CARS.some(function (c) { return c.id === car; })) state.carModel = car;
    } catch (e) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem("md_analog", state.analogMode ? "1" : "0");
      localStorage.setItem("md_cap", String(state.throttleCap));
      localStorage.setItem("md_inv_t", state.invertThrottle ? "1" : "0");
      localStorage.setItem("md_inv_s", state.invertSteering ? "1" : "0");
      localStorage.setItem("md_car", state.carModel);
    } catch (e) {}
  }

  function showToast(msg, ms) {
    el.toastBox.textContent = msg;
    el.toastBox.classList.remove("is-hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toastBox.classList.add("is-hidden");
    }, ms || 2200);
  }

  var confirmCb = null;
  function openConfirm(title, msg, okText, onOk) {
    el.confirmTitle.textContent = title;
    el.confirmMsg.textContent = msg;
    el.btnConfirmOk.textContent = okText || "OK";
    confirmCb = onOk;
    el.modalConfirm.classList.remove("is-hidden");
  }
  el.btnConfirmCancel.addEventListener("click", function () {
    el.modalConfirm.classList.add("is-hidden");
    confirmCb = null;
  });
  el.btnConfirmOk.addEventListener("click", function () {
    el.modalConfirm.classList.add("is-hidden");
    var fn = confirmCb;
    confirmCb = null;
    if (fn) fn();
  });

  function toHex2(v) {
    var n = Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
    return (n < 16 ? "0" : "") + n.toString(16).toUpperCase();
  }

  function buildPacket() {
    var bits = "0000" + state.speedMode + state.cruiseMode + state.lightMode;
    var modeByte = parseInt(bits, 2);
    var sum = state.speedA + state.speedB + modeByte;
    var chk = 255 - (sum & 255);
    return toHex2(state.speedA) + toHex2(state.speedB) + "00000000" + toHex2(modeByte) + "00" + toHex2(chk);
  }

  function startPacketLoop() {
    stopPacketLoop();
    if (!state.bleConnected || !Native) return;
    Native.sendPacket(buildPacket());
    orderTimer = setInterval(function () {
      if (state.bleConnected && Native) Native.sendPacket(buildPacket());
    }, 55);
  }

  function stopPacketLoop() {
    if (orderTimer) {
      clearInterval(orderTimer);
      orderTimer = null;
    }
  }

  function updateCarVisuals() {
    var car = CARS.find(function (c) { return c.id === state.carModel; }) || CARS[0];
    el.carWrap.className = "car-wrap " + car.chassis;
    if (el.carImg.getAttribute("src") !== car.img) el.carImg.setAttribute("src", car.img);

    var steerNorm = (state.speedB - 127) / 128;
    var thrNorm = (state.speedA - 127) / 128;
    var wheelDeg = Math.round(28 * steerNorm);
    el.wheelFl.style.transform = "rotate(" + wheelDeg + "deg)";
    el.wheelFr.style.transform = "rotate(" + wheelDeg + "deg)";

    if (thrNorm > 0.08 && Math.abs(steerNorm) > 0.08) {
      var d = Math.min(1, (thrNorm - 0.08) / 0.55) * steerNorm;
      var deg = Math.round(15 * d);
      var tx = Math.round(-6 * d);
      el.carWrap.style.transform = "translateX(" + tx + "px) rotate(" + deg + "deg)";
    } else {
      el.carWrap.style.transform = "translateX(0px) rotate(0deg)";
    }

    var hlCls = (state.lightState === 0 || state.lightState === 3) ? "is-hl-on"
      : (state.lightState === 1 ? "is-hl-blink" : "is-hl-off");
    var isRev = state.speedA < 122;
    var tlCls = isRev ? "is-rev-bright"
      : ((state.lightState === 0 || state.lightState === 2) ? "is-tl-on"
      : (state.lightState === 1 ? "is-tl-blink" : "is-tl-off"));

    el.beamL.className = "car-beam is-left " + hlCls;
    el.beamR.className = "car-beam is-right " + hlCls;
    el.hlL.className = "car-hl is-left " + hlCls;
    el.hlR.className = "car-hl is-right " + hlCls;
    el.tlL.className = "car-tl is-left " + tlCls;
    el.tlR.className = "car-tl is-right " + tlCls;
    el.tlBar.className = "car-tl-bar " + tlCls;
    el.tailGlow.className = "car-tail-glow " + tlCls;

    updatePadReadouts();
  }

  function updatePadReadouts() {
    var thrPct = Math.round(((state.speedA - 127) / 128) * 100);
    var thrText = thrPct === 0 ? "0%" : (thrPct > 0 ? "+" : "") + thrPct + "%";
    var strPct = Math.round(((state.speedB - 127) / 128) * 100);
    var strText = strPct === 0 ? "CENTER" : (strPct < 0 ? "L " + Math.abs(strPct) + "%" : "R " + strPct + "%");

    var tVal = document.getElementById("val-throttle");
    var sVal = document.getElementById("val-steer");
    if (tVal) tVal.textContent = thrText;
    if (sVal) sVal.textContent = strText;

    var wheel = document.getElementById("gyro-wheel");
    if (wheel) wheel.style.transform = "rotate(" + state.gyroRotate + "deg)";
    var fwdBtn = document.getElementById("btn-fwd");
    var revBtn = document.getElementById("btn-rev");
    if (fwdBtn) fwdBtn.classList.toggle("is-pressed", state.speedA > 132);
    if (revBtn) revBtn.classList.toggle("is-pressed", state.speedA < 122);
  }

  function renderControlPads() {
    state.speedA = 127;
    state.speedB = 127;
    if (state.isGyro) {
      el.leftCard.className = "pad-card gyro-pedals-card";
      el.rightCard.className = "pad-card gyro-steer-card";
      el.leftCard.innerHTML =
        '<div class="pad-head"><span class="pad-title">THROTTLE</span><span id="val-throttle" class="pad-val">0%</span></div>' +
        '<div class="gyro-pedals">' +
          '<button id="btn-fwd" type="button" class="pedal-btn is-fwd-btn">&#9650; FWD</button>' +
          '<button id="btn-rev" type="button" class="pedal-btn is-rev-btn">&#9660; REV</button>' +
        '</div>';
      el.rightCard.innerHTML =
        '<div class="pad-head"><span class="pad-title">TILT STEER</span><span id="val-steer" class="pad-val">CENTER</span></div>' +
        '<div class="gyro-wheel-wrap"><div id="gyro-wheel" class="gyro-wheel"><div class="gyro-marker"></div><div class="gyro-spokes"></div><div class="gyro-hub">TILT</div></div></div>' +
        '<button id="btn-gyro-inv" type="button" class="tune-toggle gyro-inv-btn' + (state.gyroInvert ? " is-active" : "") + '">' + (state.gyroInvert ? "Steer: Inverted" : "Steer: Normal") + "</button>";
      bindGyroPadEvents();
    } else {
      el.leftCard.className = "pad-card";
      el.rightCard.className = "pad-card";
      var thrHtml =
        '<div class="pad-head"><span class="pad-title">THROTTLE</span><span id="val-throttle" class="pad-val">0%</span></div>' +
        '<div class="pad-slot"><div class="rk-wrap"><div id="rk-v" class="rk-track rk-v">' +
          '<span class="rk-dir rk-dir-up">&#9650; FWD</span><span class="rk-dir rk-dir-down">&#9660; REV</span>' +
          '<div class="rk-mid-v"></div><div id="thumb-v" class="rk-thumb"><div class="rk-thumb-core"></div></div>' +
        '</div></div></div>';
      var strHtml =
        '<div class="pad-head"><span class="pad-title">STEERING</span><span id="val-steer" class="pad-val">CENTER</span></div>' +
        '<div class="pad-slot"><div class="rk-wrap"><div id="rk-h" class="rk-track rk-h">' +
          '<span class="rk-dir rk-dir-left">&#9664; L</span><span class="rk-dir rk-dir-right">R &#9654;</span>' +
          '<div class="rk-mid-h"></div><div id="thumb-h" class="rk-thumb"><div class="rk-thumb-core"></div></div>' +
        '</div></div></div>';
      el.leftCard.innerHTML = state.isSwap ? strHtml : thrHtml;
      el.rightCard.innerHTML = state.isSwap ? thrHtml : strHtml;
      bindRockerEvents();
    }
    updateCarVisuals();
  }

  function bindTouchTracker(element, onMove, onEnd) {
    if (!element) return;
    var activeId = null;
    function findTouch(touchList) {
      for (var i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === activeId) return touchList[i];
      }
      return null;
    }
    element.addEventListener("touchstart", function (e) {
      e.preventDefault();
      if (activeId === null && e.changedTouches.length > 0) {
        var t = e.changedTouches[0];
        activeId = t.identifier;
        onMove(t.clientX, t.clientY);
      }
    }, { passive: false });
    element.addEventListener("touchmove", function (e) {
      e.preventDefault();
      var t = findTouch(e.touches) || findTouch(e.changedTouches);
      if (t) onMove(t.clientX, t.clientY);
    }, { passive: false });
    function release(e) {
      var t = findTouch(e.changedTouches);
      if (t) {
        activeId = null;
        onEnd();
      }
    }
    element.addEventListener("touchend", release);
    element.addEventListener("touchcancel", release);

    // Mouse fallback for desktop preview
    var mouseDown = false;
    element.addEventListener("mousedown", function (e) { mouseDown = true; onMove(e.clientX, e.clientY); });
    window.addEventListener("mousemove", function (e) { if (mouseDown) onMove(e.clientX, e.clientY); });
    window.addEventListener("mouseup", function () { if (mouseDown) { mouseDown = false; onEnd(); } });
  }

  function bindRockerEvents() {
    var rkv = document.getElementById("rk-v");
    var thumbV = document.getElementById("thumb-v");
    bindTouchTracker(rkv, function (cx, cy) {
      var rect = rkv.getBoundingClientRect();
      var maxDist = Math.max(24, (rect.height - 62) * 0.5);
      var dy = Math.max(-maxDist, Math.min(maxDist, cy - (rect.top + rect.height * 0.5)));
      var norm = -dy / maxDist; // +1 up, -1 down
      var mag = Math.abs(norm);
      var out = mag < 0.08 ? 0 : (state.analogMode ? norm : (norm > 0 ? 1 : -1));
      var val = Math.round(127 + 128 * out * (state.throttleCap || 1));
      if (state.invertThrottle) val = 254 - val;
      state.speedA = Math.max(0, Math.min(255, val));
      thumbV.style.transform = "translateY(" + dy.toFixed(1) + "px)";
      rkv.classList.toggle("is-up", out > 0.08);
      rkv.classList.toggle("is-down", out < -0.08);
      updateCarVisuals();
    }, function () {
      state.speedA = 127;
      thumbV.style.transform = "translateY(0px)";
      rkv.classList.remove("is-up", "is-down");
      updateCarVisuals();
    });

    var rkh = document.getElementById("rk-h");
    var thumbH = document.getElementById("thumb-h");
    bindTouchTracker(rkh, function (cx) {
      var rect = rkh.getBoundingClientRect();
      var maxDist = Math.max(24, (rect.width - 62) * 0.5);
      var dx = Math.max(-maxDist, Math.min(maxDist, cx - (rect.left + rect.width * 0.5)));
      var norm = dx / maxDist; // +1 right, -1 left
      var mag = Math.abs(norm);
      var out = mag < 0.08 ? 0 : (state.analogMode ? norm : (norm > 0 ? 1 : -1));
      var val = Math.round(127 + 128 * out);
      if (state.invertSteering) val = 254 - val;
      state.speedB = Math.max(0, Math.min(255, val));
      thumbH.style.transform = "translateX(" + dx.toFixed(1) + "px)";
      rkh.classList.toggle("is-right", out > 0.08);
      rkh.classList.toggle("is-left", out < -0.08);
      updateCarVisuals();
    }, function () {
      state.speedB = 127;
      thumbH.style.transform = "translateX(0px)";
      rkh.classList.remove("is-right", "is-left");
      updateCarVisuals();
    });
  }

  function bindGyroPadEvents() {
    var fwd = document.getElementById("btn-fwd");
    var rev = document.getElementById("btn-rev");
    var inv = document.getElementById("btn-gyro-inv");

    function setThrottle(dir) {
      var delta = Math.round(128 * (state.throttleCap || 1)) * dir;
      if (state.invertThrottle) delta = -delta;
      state.speedA = Math.max(0, Math.min(255, 127 + delta));
      updateCarVisuals();
    }
    bindTouchTracker(fwd, function () { setThrottle(1); }, function () { setThrottle(0); });
    bindTouchTracker(rev, function () { setThrottle(-1); }, function () { setThrottle(0); });
    inv.addEventListener("click", function () {
      state.gyroInvert = !state.gyroInvert;
      inv.classList.toggle("is-active", state.gyroInvert);
      inv.textContent = state.gyroInvert ? "Steer: Inverted" : "Steer: Normal";
    });
  }

  function renderCarChips() {
    el.carChips.innerHTML = "";
    CARS.forEach(function (car) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "car-chip chip-" + car.id + (state.carModel === car.id ? " is-selected" : "");
      btn.textContent = car.label;
      btn.addEventListener("click", function () {
        state.carModel = car.id;
        savePrefs();
        renderCarChips();
        updateCarVisuals();
      });
      el.carChips.appendChild(btn);
    });
  }

  function renderTuneButtons() {
    renderCarChips();
    el.btnAnalog.classList.toggle("is-active", state.analogMode);
    el.btnAnalog.textContent = state.analogMode ? "Analog (0-255)" : "Digital Snap";
    el.btnCap.textContent = Math.round(state.throttleCap * 100) + "%";
    el.btnInvThr.classList.toggle("is-active", state.invertThrottle);
    el.btnInvThr.textContent = state.invertThrottle ? "Inverted" : "Normal";
    el.btnInvStr.classList.toggle("is-active", state.invertSteering);
    el.btnInvStr.textContent = state.invertSteering ? "Inverted" : "Normal";
  }

  function renderTopBar() {
    el.btnBle.className = "ble-pill " + (state.bleConnected ? "is-on" : "is-off");
    el.bleLabel.textContent = state.bleConnected ? "Connected" : "Connect";

    var lightLabels = ["Lights: All", "Lights: Blink", "Lights: Tail", "Lights: Head", "Lights: Off"];
    el.btnLight.textContent = lightLabels[state.lightState];
    el.btnLight.classList.toggle("is-light-on", state.lightState !== 4);

    el.btnCruise.classList.toggle("is-cruise-on", state.isCruiseOn);

    el.btnSpeed.className = "act-pill is-speed spd-" + state.speedLevel;
    el.btnSpeed.textContent = state.speedLevel === 1 ? "SPD: LOW" : state.speedLevel === 2 ? "SPD: MED" : "SPD: HIGH";

    el.btnMode.classList.toggle("is-gyro-on", state.isGyro);
    el.btnMode.textContent = state.isGyro ? "Mode: Gyro" : "Mode: Stick";

    el.btnSwap.classList.toggle("is-swap-on", state.isSwap);
    el.btnTune.classList.toggle("is-tune-on", !el.modalTune.classList.contains("is-hidden"));
  }

  // Top bar actions
  el.btnBle.addEventListener("click", function () {
    if (state.bleConnected) {
      openConfirm("Bluetooth Connected", "Connected to " + (state.bleName || "HB TOYS64") + ". Disconnect?", "Disconnect", function () {
        if (Native) Native.disconnect();
      });
    } else {
      state.devices = [];
      renderDevicesList();
      el.modalBle.classList.remove("is-hidden");
      if (Native) Native.startScan(false);
    }
  });

  el.btnScan.addEventListener("click", function () {
    state.devices = [];
    renderDevicesList();
    if (Native) Native.startScan(false);
  });

  el.btnBleClose.addEventListener("click", function () {
    el.modalBle.classList.add("is-hidden");
    if (Native) Native.stopScan();
  });

  el.btnLight.addEventListener("click", function () {
    state.lightState = (state.lightState + 1) % 5;
    clearTimeout(lightPulseTimer);
    clearTimeout(lightGapTimer);
    if (state.lightMode === "1") {
      state.lightMode = "0";
      lightGapTimer = setTimeout(function () {
        state.lightMode = "1";
        lightPulseTimer = setTimeout(function () { state.lightMode = "0"; }, 450);
      }, 80);
    } else {
      state.lightMode = "1";
      lightPulseTimer = setTimeout(function () { state.lightMode = "0"; }, 450);
    }
    renderTopBar();
    updateCarVisuals();
  });

  el.btnCruise.addEventListener("click", function () {
    state.isCruiseOn = !state.isCruiseOn;
    clearTimeout(cruisePulseTimer);
    clearTimeout(cruiseGapTimer);
    if (state.cruiseMode === "1") {
      state.cruiseMode = "0";
      cruiseGapTimer = setTimeout(function () {
        state.cruiseMode = "1";
        cruisePulseTimer = setTimeout(function () { state.cruiseMode = "0"; }, 450);
      }, 80);
    } else {
      state.cruiseMode = "1";
      cruisePulseTimer = setTimeout(function () { state.cruiseMode = "0"; }, 450);
    }
    renderTopBar();
  });

  el.btnSpeed.addEventListener("click", function () {
    state.speedLevel = (state.speedLevel % 3) + 1;
    state.speedMode = state.speedLevel === 1 ? "10" : state.speedLevel === 2 ? "01" : "00";
    renderTopBar();
    showToast(state.speedLevel === 1 ? "Speed: Low" : state.speedLevel === 2 ? "Speed: Medium" : "Speed: High", 750);
  });

  el.btnMode.addEventListener("click", function () {
    state.isGyro = !state.isGyro;
    state.gyroInvert = state.invertSteering;
    if (Native) Native.setGyroEnabled(state.isGyro);
    renderTopBar();
    renderControlPads();
  });

  el.btnSwap.addEventListener("click", function () {
    state.isSwap = !state.isSwap;
    renderTopBar();
    renderControlPads();
  });

  el.btnTune.addEventListener("click", function () {
    renderTuneButtons();
    el.modalTune.classList.remove("is-hidden");
    renderTopBar();
  });
  function closeTune() {
    el.modalTune.classList.add("is-hidden");
    renderTopBar();
  }
  el.btnTuneClose.addEventListener("click", closeTune);
  el.btnDoneTune.addEventListener("click", closeTune);
  el.btnAnalog.addEventListener("click", function () { state.analogMode = !state.analogMode; savePrefs(); renderTuneButtons(); });
  el.btnCap.addEventListener("click", function () {
    state.throttleCap = state.throttleCap === 1 ? 0.75 : state.throttleCap === 0.75 ? 0.5 : 1;
    savePrefs();
    renderTuneButtons();
  });
  el.btnInvThr.addEventListener("click", function () { state.invertThrottle = !state.invertThrottle; savePrefs(); renderTuneButtons(); });
  el.btnInvStr.addEventListener("click", function () { state.invertSteering = !state.invertSteering; savePrefs(); renderTuneButtons(); });
  el.btnResetTune.addEventListener("click", function () {
    state.carModel = "r35";
    state.analogMode = true;
    state.throttleCap = 1;
    state.invertThrottle = false;
    state.invertSteering = false;
    savePrefs();
    renderTuneButtons();
    updateCarVisuals();
  });

  el.btnHelp.addEventListener("click", function () { el.screenPrivacy.classList.remove("is-hidden"); });
  el.btnPrivBack.addEventListener("click", function () { el.screenPrivacy.classList.add("is-hidden"); });

  el.btnExit.addEventListener("click", function () {
    openConfirm("Exit Micro Drift", "Close the controller app?", "Exit", function () {
      if (Native) Native.exitApp();
      else window.close();
    });
  });

  function renderDevicesList() {
    el.deviceList.innerHTML = "";
    el.deviceEmpty.classList.toggle("is-hidden", state.devices.length > 0);
    state.devices.forEach(function (d) {
      var row = document.createElement("button");
      row.type = "button";
      row.className = "device-row";
      row.innerHTML = '<span class="device-name">' + d.name + '</span><span class="device-id">' + d.address + "</span>";
      row.addEventListener("click", function () {
        el.modalBle.classList.add("is-hidden");
        showToast("Connecting to " + d.name + "...", 1800);
        if (Native) Native.connectDevice(d.address);
      });
      el.deviceList.appendChild(row);
    });
  }

  // Native -> JS Callbacks
  window.__onBleDevice = function (name, address, rssi) {
    if (!state.devices.some(function (d) { return d.address === address; })) {
      state.devices.push({ name: name, address: address, rssi: rssi });
      renderDevicesList();
    }
  };

  window.__onBleState = function (connected, name) {
    state.bleConnected = !!connected;
    state.bleName = name || "";
    if (state.bleConnected) {
      state.lightState = 0;
      state.isCruiseOn = false;
      el.modalBle.classList.add("is-hidden");
      showToast("Connected to " + (state.bleName || "HB TOYS64"), 1800);
      startPacketLoop();
    } else {
      state.isCruiseOn = false;
      stopPacketLoop();
      showToast("Bluetooth disconnected", 1500);
    }
    renderTopBar();
    updateCarVisuals();
  };

  window.__onScanTimeout = function () {
    if (!state.bleConnected) {
      el.deviceEmpty.textContent = state.devices.length === 0 ? "No BLE car found. Power on the car and tap Scan." : "";
      showToast("Car not found yet. Tap Connect to scan.", 2400);
    }
  };

  window.__onBleNotice = function (msg) {
    showToast(msg, 2600);
  };

  window.__onAccel = function (yVal) {
    if (!state.isGyro) return;
    var y = Number(yVal) || 0;
    var dead = 0.8;
    if (Math.abs(y) <= dead) {
      state.speedB = 127;
      state.gyroRotate = 0;
    } else {
      var s = Math.min(1, (Math.abs(y) - dead) / 4.7);
      var delta = Math.round(128 * s);
      var right = y > 0;
      if (state.gyroInvert) right = !right;
      state.speedB = right ? Math.min(255, 127 + delta) : Math.max(0, 127 - delta);
      state.gyroRotate = Math.round((right ? 1 : -1) * s * 45);
    }
    updateCarVisuals();
  };

  // 60fps Curving Road + Forward Drift Rear-Tire Smoke Canvas
  function startCanvasLoop() {
    var ctx = el.canvas.getContext("2d");
    var curSteer = 0;
    var offset = 0;
    var smokes = [];
    var skids = [];

    function resize() {
      var r = el.arena.getBoundingClientRect();
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      if (r.width > 0 && r.height > 0) {
        el.canvas.width = Math.round(r.width * dpr);
        el.canvas.height = Math.round(r.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    resize();
    window.addEventListener("resize", resize);

    function frame() {
      var r = el.arena.getBoundingClientRect();
      var w = r.width;
      var h = r.height;
      if (w > 0 && h > 0) {
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        if (Math.abs(el.canvas.width - Math.round(w * dpr)) > 4) resize();

        var st = (state.speedB - 127) / 128;
        var th = (state.speedA - 127) / 128;
        curSteer += 0.16 * (st - curSteer);
        if (Math.abs(th) > 0.03) {
          offset = (offset + 9.5 * th) % 64;
          if (offset < 0) offset += 64;
        }

        ctx.fillStyle = "#0a0e16";
        ctx.fillRect(0, 0, w, h);

        var cx = 0.5 * w;
        var cy = 0.53 * h;
        var halfRoad = Math.min(0.41 * w, 136);
        var bend = curSteer * (0.34 * w);

        function rc(y) {
          if (y <= cy) {
            var t = (cy - y) / cy;
            return cx + bend * t * t;
          }
          var t2 = (y - cy) / (h - cy);
          return cx - 0.24 * bend * t2 * t2;
        }

        var steps = 28;
        ctx.beginPath();
        for (var i = 0; i <= steps; i++) {
          var y = (i / steps) * h;
          if (i === 0) ctx.moveTo(rc(y) - halfRoad, y);
          else ctx.lineTo(rc(y) - halfRoad, y);
        }
        for (var j = steps; j >= 0; j--) {
          var yBack = (j / steps) * h;
          ctx.lineTo(rc(yBack) + halfRoad, yBack);
        }
        ctx.closePath();

        var grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "#161c26");
        grad.addColorStop(0.5, "#252e3d");
        grad.addColorStop(1, "#161c26");
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = "rgba(148,163,184,0.22)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (var k = 0; k <= steps; k++) {
          var yl = (k / steps) * h;
          if (k === 0) ctx.moveTo(rc(yl) - halfRoad + 4, yl);
          else ctx.lineTo(rc(yl) - halfRoad + 4, yl);
        }
        ctx.stroke();

        ctx.beginPath();
        for (var k2 = 0; k2 <= steps; k2++) {
          var yr = (k2 / steps) * h;
          if (k2 === 0) ctx.moveTo(rc(yr) + halfRoad - 4, yr);
          else ctx.lineTo(rc(yr) + halfRoad - 4, yr);
        }
        ctx.stroke();

        // Center white dashes ONLY
        ctx.strokeStyle = "rgba(248,250,252,0.88)";
        ctx.lineWidth = 5;
        ctx.lineCap = "butt";
        for (var ys = -64 + offset; ys < h + 64; ys += 64) {
          var y0 = Math.max(0, ys);
          var y1 = Math.min(h, ys + 28);
          if (y1 > y0) {
            ctx.beginPath();
            ctx.moveTo(rc(y0), y0);
            var ym = 0.5 * (y0 + y1);
            ctx.lineTo(rc(ym), ym);
            ctx.lineTo(rc(y1), y1);
            ctx.stroke();
          }
        }

        // Forward drift rear-wheel tire smoke + skid streaks
        if (th > 0.08 && Math.abs(st) > 0.08) {
          var di = Math.min(1, (th - 0.08) / 0.55) * Math.abs(st);
          var sgn = st >= 0 ? 1 : -1;
          var ang = (15 * di * sgn * Math.PI) / 180;
          var tx = -6 * di * sgn;
          var cosA = Math.cos(ang);
          var sinA = Math.sin(ang);
          [-45, 45].forEach(function (lx) {
            var ly = 76;
            var wx = 0.5 * w + tx + (lx * cosA - ly * sinA);
            var wy = 0.5 * h + (lx * sinA + ly * cosA);
            skids.push({ x: wx, y: wy, a: 0.38 * di, life: 1 });
            for (var p = 0; p < 2; p++) {
              smokes.push({
                x: wx + (Math.random() - 0.5) * 8,
                y: wy + (Math.random() - 0.5) * 6,
                vx: -sgn * (0.8 + 1.8 * Math.random()) * di + (Math.random() - 0.5) * 0.9,
                vy: 2.6 + 3.8 * th + Math.random() * 1.4,
                r: 8 + 6 * Math.random(),
                vr: 0.85 + 0.55 * Math.random(),
                a: 0.34 + 0.22 * di,
                life: 1
              });
            }
          });
        }

        for (var si = skids.length - 1; si >= 0; si--) {
          var sk = skids[si];
          sk.y += 4.8 * Math.max(0.35, th) + 1.5;
          sk.life -= 0.035;
          if (sk.life <= 0 || sk.y > h + 20) {
            skids.splice(si, 1);
            continue;
          }
          ctx.fillStyle = "rgba(8,10,16," + (sk.a * sk.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(sk.x, sk.y, 5.5, 0, 6.283);
          ctx.fill();
        }

        for (var mi = smokes.length - 1; mi >= 0; mi--) {
          var sm = smokes[mi];
          sm.x += sm.vx;
          sm.y += sm.vy;
          sm.r += sm.vr;
          sm.life -= 0.024;
          if (sm.life <= 0 || sm.y > h + 60) {
            smokes.splice(mi, 1);
            continue;
          }
          var al = sm.a * sm.life * sm.life;
          var sg = ctx.createRadialGradient(sm.x, sm.y, 1, sm.x, sm.y, sm.r);
          sg.addColorStop(0, "rgba(241,245,249," + al.toFixed(3) + ")");
          sg.addColorStop(0.55, "rgba(203,213,225," + (al * 0.55).toFixed(3) + ")");
          sg.addColorStop(1, "rgba(148,163,184,0)");
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sm.x, sm.y, sm.r, 0, 6.283);
          ctx.fill();
        }
        if (smokes.length > 180) smokes.splice(0, smokes.length - 180);
        if (skids.length > 90) skids.splice(0, skids.length - 90);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  loadPrefs();
  renderTopBar();
  renderControlPads();
  renderCarChips();
  startCanvasLoop();
  if (Native) {
    setTimeout(function () {
      Native.startScan(true);
    }, 350);
  }
})();
