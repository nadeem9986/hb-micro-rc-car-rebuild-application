package com.microdrift.controller;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public class BleBridge implements SensorEventListener {
    public static final int REQ_BLE_PERMS = 1001;
    public static final int REQ_ENABLE_BT = 1002;
    private static final String TARGET_DEVICE_NAME = "HB TOYS64";
    private static final UUID CCCD_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private final Activity activity;
    private final WebView webView;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SensorManager sensorManager;
    private final Sensor accelerometer;

    private BluetoothAdapter bluetoothAdapter;
    private BluetoothLeScanner scanner;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic writeChar;
    private BluetoothGattCharacteristic notifyChar;

    private final Map<String, BluetoothDevice> discoveredDevices = new HashMap<>();
    private boolean scanning = false;
    private boolean autoConnectMode = false;
    private boolean connected = false;
    private boolean pendingAutoScan = false;
    private boolean writeInFlight = false;
    private byte[] pendingPacket = null;
    private int writeType = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
    private int failedWrites = 0;

    public BleBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        BluetoothManager bm = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        if (bm != null) {
            this.bluetoothAdapter = bm.getAdapter();
        }
        this.sensorManager = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
        this.accelerometer = sensorManager != null ? sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) : null;
    }

    private void emitJs(final String call) {
        handler.post(() -> webView.evaluateJavascript(call, null));
    }

    private boolean hasBlePermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return activity.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                    && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        }
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestBlePermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            activity.requestPermissions(new String[]{
                    Manifest.permission.BLUETOOTH_SCAN,
                    Manifest.permission.BLUETOOTH_CONNECT
            }, REQ_BLE_PERMS);
        } else {
            activity.requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION
            }, REQ_BLE_PERMS);
        }
    }

    public void onPermissionsResult(int requestCode, int[] grantResults) {
        if (requestCode != REQ_BLE_PERMS) return;
        boolean allGranted = grantResults.length > 0;
        for (int res : grantResults) {
            if (res != PackageManager.PERMISSION_GRANTED) {
                allGranted = false;
                break;
            }
        }
        if (allGranted) {
            startScan(pendingAutoScan);
        } else {
            emitJs("window.__onBleNotice && window.__onBleNotice('Bluetooth permission is required to scan and connect.')");
            emitJs("window.__onScanTimeout && window.__onScanTimeout()");
        }
    }

    public void onActivityResult(int requestCode, int resultCode) {
        if (requestCode == REQ_ENABLE_BT) {
            if (resultCode == Activity.RESULT_OK) {
                startScan(pendingAutoScan);
            } else {
                emitJs("window.__onBleNotice && window.__onBleNotice('Please turn on Bluetooth to connect to the car.')");
                emitJs("window.__onScanTimeout && window.__onScanTimeout()");
            }
        }
    }

    @JavascriptInterface
    public void startScan(final boolean autoConnect) {
        handler.post(() -> startScanInternal(autoConnect));
    }

    @SuppressLint("MissingPermission")
    private void startScanInternal(boolean autoConnect) {
        pendingAutoScan = autoConnect;
        if (bluetoothAdapter == null) {
            emitJs("window.__onBleNotice && window.__onBleNotice('Bluetooth LE is not supported on this device.')");
            emitJs("window.__onScanTimeout && window.__onScanTimeout()");
            return;
        }
        if (!hasBlePermissions()) {
            requestBlePermissions();
            return;
        }
        if (!bluetoothAdapter.isEnabled()) {
            Intent enableBt = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
            activity.startActivityForResult(enableBt, REQ_ENABLE_BT);
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            LocationManager lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
            boolean locEnabled = lm != null && (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? lm.isLocationEnabled()
                    : lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
            if (!locEnabled) {
                emitJs("window.__onBleNotice && window.__onBleNotice('Please turn on Location service for BLE scanning on Android 11 or older.')");
            }
        }

        stopScanInternal();
        discoveredDevices.clear();
        autoConnectMode = autoConnect;
        scanner = bluetoothAdapter.getBluetoothLeScanner();
        if (scanner == null) {
            emitJs("window.__onScanTimeout && window.__onScanTimeout()");
            return;
        }

        ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();
        scanning = true;
        scanner.startScan(null, settings, scanCallback);
        handler.postDelayed(scanTimeoutRunnable, 12000L);
    }

    private final Runnable scanTimeoutRunnable = () -> {
        if (scanning) {
            stopScanInternal();
            if (!connected) {
                emitJs("window.__onScanTimeout && window.__onScanTimeout()");
            }
        }
    };

    @JavascriptInterface
    public void stopScan() {
        handler.post(this::stopScanInternal);
    }

    @SuppressLint("MissingPermission")
    private void stopScanInternal() {
        handler.removeCallbacks(scanTimeoutRunnable);
        if (scanning && scanner != null && hasBlePermissions() && bluetoothAdapter != null && bluetoothAdapter.isEnabled()) {
            try {
                scanner.stopScan(scanCallback);
            } catch (Exception ignored) {
            }
        }
        scanning = false;
    }

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (result == null || result.getDevice() == null) return;
            BluetoothDevice dev = result.getDevice();
            String addr = dev.getAddress();
            String name = dev.getName();
            if ((name == null || name.isEmpty()) && result.getScanRecord() != null) {
                name = result.getScanRecord().getDeviceName();
            }
            if (name == null || name.trim().isEmpty()) return;

            boolean isNew = !discoveredDevices.containsKey(addr);
            discoveredDevices.put(addr, dev);
            if (isNew) {
                emitJs("window.__onBleDevice && window.__onBleDevice("
                        + JSONObject.quote(name.trim()) + ","
                        + JSONObject.quote(addr) + ","
                        + result.getRssi() + ")");
            }
            if (autoConnectMode && TARGET_DEVICE_NAME.equals(name.trim()) && !connected) {
                autoConnectMode = false;
                stopScanInternal();
                connectDeviceInternal(addr);
            }
        }

        @Override
        public void onScanFailed(int errorCode) {
            scanning = false;
            emitJs("window.__onScanTimeout && window.__onScanTimeout()");
        }
    };

    @JavascriptInterface
    public void connectDevice(final String address) {
        handler.post(() -> connectDeviceInternal(address));
    }

    @SuppressLint("MissingPermission")
    private void connectDeviceInternal(String address) {
        if (!hasBlePermissions() || bluetoothAdapter == null || address == null) return;
        stopScanInternal();
        closeGattInternal();

        BluetoothDevice dev = discoveredDevices.get(address);
        if (dev == null) {
            try {
                dev = bluetoothAdapter.getRemoteDevice(address);
            } catch (IllegalArgumentException e) {
                emitJs("window.__onBleState && window.__onBleState(false,'')");
                return;
            }
        }
        failedWrites = 0;
        writeInFlight = false;
        pendingPacket = null;
        gatt = dev.connectGatt(activity, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (g != gatt) return;
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                handler.postDelayed(() -> {
                    if (gatt == g && hasBlePermissions()) {
                        g.discoverServices();
                    }
                }, 350L);
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                handler.post(() -> {
                    closeGattInternal();
                    emitJs("window.__onBleState && window.__onBleState(false,'')");
                });
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            if (g != gatt || status != BluetoothGatt.GATT_SUCCESS) {
                handler.post(() -> disconnectInternal());
                return;
            }

            BluetoothGattCharacteristic foundWrite = null;
            BluetoothGattCharacteristic foundNotify = null;

            List<BluetoothGattService> services = g.getServices();
            // Match exact HB TOYS64 layout first: primary service with 2 characteristics (1 write, 1 notify)
            for (BluetoothGattService svc : services) {
                if (svc.getType() != BluetoothGattService.SERVICE_TYPE_PRIMARY) continue;
                List<BluetoothGattCharacteristic> chars = svc.getCharacteristics();
                if (chars.size() == 2) {
                    BluetoothGattCharacteristic w = null;
                    BluetoothGattCharacteristic n = null;
                    for (BluetoothGattCharacteristic ch : chars) {
                        int p = ch.getProperties();
                        if ((p & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) n = ch;
                        if ((p & (BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0) w = ch;
                    }
                    if (w != null && n != null) {
                        foundWrite = w;
                        foundNotify = n;
                        break;
                    }
                }
            }

            // Fallback across any primary service
            if (foundWrite == null) {
                for (BluetoothGattService svc : services) {
                    if (svc.getType() != BluetoothGattService.SERVICE_TYPE_PRIMARY) continue;
                    BluetoothGattCharacteristic w = null;
                    BluetoothGattCharacteristic n = null;
                    for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
                        int p = ch.getProperties();
                        if (n == null && (p & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) n = ch;
                        if (w == null && (p & (BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0) w = ch;
                    }
                    if (w != null) {
                        foundWrite = w;
                        foundNotify = n;
                        break;
                    }
                }
            }

            if (foundWrite == null) {
                handler.post(() -> disconnectInternal());
                return;
            }

            writeChar = foundWrite;
            notifyChar = foundNotify;
            int props = writeChar.getProperties();
            writeType = (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                    ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                    : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;

            if (notifyChar != null && hasBlePermissions()) {
                g.setCharacteristicNotification(notifyChar, true);
                BluetoothGattDescriptor desc = notifyChar.getDescriptor(CCCD_UUID);
                if (desc != null) {
                    boolean initiated = writeDescriptorCompat(g, desc, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    if (initiated) {
                        // Safety fallback in case descriptor callback delays
                        handler.postDelayed(() -> markConnectedIfReady(g), 600L);
                        return;
                    }
                }
            }
            markConnectedIfReady(g);
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor descriptor, int status) {
            markConnectedIfReady(g);
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic characteristic, int status) {
            handler.post(() -> {
                writeInFlight = false;
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    failedWrites = 0;
                } else {
                    failedWrites++;
                    if (failedWrites >= 25) {
                        disconnectInternal();
                        return;
                    }
                }
                byte[] next = pendingPacket;
                pendingPacket = null;
                if (next != null && gatt == g && writeChar != null && connected) {
                    writeBytesInternal(next);
                }
            });
        }
    };

    @SuppressLint("MissingPermission")
    private void markConnectedIfReady(BluetoothGatt g) {
        handler.post(() -> {
            if (gatt == g && writeChar != null && !connected) {
                connected = true;
                String devName = TARGET_DEVICE_NAME;
                try {
                    String n = g.getDevice() != null ? g.getDevice().getName() : null;
                    if (n != null && !n.trim().isEmpty()) devName = n.trim();
                } catch (Exception ignored) {
                }
                emitJs("window.__onBleState && window.__onBleState(true," + JSONObject.quote(devName) + ")");
            }
        });
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("MissingPermission")
    private boolean writeDescriptorCompat(BluetoothGatt g, BluetoothGattDescriptor desc, byte[] value) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return g.writeDescriptor(desc, value) == BluetoothGatt.GATT_SUCCESS;
        }
        desc.setValue(value);
        return g.writeDescriptor(desc);
    }

    @JavascriptInterface
    public void sendPacket(final String hex18) {
        if (hex18 == null || hex18.length() < 18) return;
        byte[] bytes = hexToBytes(hex18);
        if (bytes == null) return;
        handler.post(() -> {
            if (!connected || gatt == null || writeChar == null) return;
            if (writeInFlight) {
                pendingPacket = bytes;
                return;
            }
            writeBytesInternal(bytes);
        });
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("MissingPermission")
    private void writeBytesInternal(byte[] data) {
        if (gatt == null || writeChar == null || !hasBlePermissions()) return;
        writeInFlight = true;
        boolean ok;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ok = gatt.writeCharacteristic(writeChar, data, writeType) == BluetoothGatt.GATT_SUCCESS;
        } else {
            writeChar.setWriteType(writeType);
            writeChar.setValue(data);
            ok = gatt.writeCharacteristic(writeChar);
        }
        if (!ok) {
            writeInFlight = false;
            failedWrites++;
            if (failedWrites >= 25) {
                disconnectInternal();
            }
        }
    }

    private static byte[] hexToBytes(String hex) {
        int len = hex.length();
        byte[] out = new byte[len / 2];
        try {
            for (int i = 0; i < out.length; i++) {
                out[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
            }
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    @JavascriptInterface
    public void disconnect() {
        handler.post(this::disconnectInternal);
    }

    private void disconnectInternal() {
        closeGattInternal();
        emitJs("window.__onBleState && window.__onBleState(false,'')");
    }

    @SuppressLint("MissingPermission")
    private void closeGattInternal() {
        connected = false;
        writeInFlight = false;
        pendingPacket = null;
        writeChar = null;
        notifyChar = null;
        if (gatt != null) {
            try {
                if (hasBlePermissions()) gatt.disconnect();
            } catch (Exception ignored) {
            }
            try {
                gatt.close();
            } catch (Exception ignored) {
            }
            gatt = null;
        }
    }

    @JavascriptInterface
    public void setGyroEnabled(final boolean enabled) {
        handler.post(() -> {
            if (sensorManager == null || accelerometer == null) return;
            sensorManager.unregisterListener(this);
            if (enabled) {
                sensorManager.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_GAME);
            }
        });
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event.sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
            float y = event.values[1];
            emitJs("window.__onAccel && window.__onAccel(" + y + ")");
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
    }

    @JavascriptInterface
    public void exitApp() {
        handler.post(() -> {
            setGyroEnabled(false);
            stopScanInternal();
            closeGattInternal();
            activity.finishAndRemoveTask();
        });
    }

    public void destroy() {
        if (sensorManager != null) sensorManager.unregisterListener(this);
        stopScanInternal();
        closeGattInternal();
    }
}
