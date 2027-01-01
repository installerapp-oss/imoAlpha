package com.imoalpha.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "ScreenShare",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        ),
        @Permission(
            alias = "contacts",
            strings = { Manifest.permission.READ_CONTACTS }
        )
    }
)
public class ScreenSharePlugin extends Plugin {

    private static final String DEVICE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    private Ringtone activeRingtone;
    private String pendingCallAction = null;
    private String pendingCallId = null;
    private String pendingInboxDeviceId = null;
    private String pendingInboxPeerId = null;
    private String pendingStartMode = "calling_web";
    private String pendingStartCallId = "";
    private String pendingStartDeviceId = "";
    private String pendingStartOwnerName = "imo User";

    @Override
    public void load() {
        CallMonitorService.setAppInForeground(true);
        captureIntentAction(getActivity() != null ? getActivity().getIntent() : null, false);

        ScreenShareService.setServiceListener(new ScreenShareService.ServiceListener() {
            @Override
            public void onStateChanged(boolean capturing, String callPhase, boolean micMuted, String roomCode) {
                emitSharingState(capturing, callPhase, micMuted, roomCode);
            }

            @Override
            public void onStopped() {
                notifyListeners("screenStopped", new JSObject());
            }
        });
    }

    private void emitSharingState(boolean capturing, String callPhase, boolean micMuted, String roomCode) {
        JSObject payload = new JSObject();
        payload.put("active", capturing);
        payload.put("callPhase", callPhase != null ? callPhase : "calling_web");
        payload.put("micMuted", micMuted);
        payload.put("roomCode", roomCode != null ? roomCode : "");
        notifyListeners("sharingStateChanged", payload);
    }

    private void captureIntentAction(Intent intent, boolean notify) {
        if (intent == null) return;
        String action = intent.getStringExtra(CallMonitorService.EXTRA_CALL_ACTION);
        if (CallMonitorService.ACTION_ACCEPT.equals(action)) {
            String callId = intent.getStringExtra(CallMonitorService.EXTRA_CALL_ID);
            intent.removeExtra(CallMonitorService.EXTRA_CALL_ACTION);
            intent.removeExtra(CallMonitorService.EXTRA_CALL_ID);
            CallMonitorService.markCallDismissed(getContext(), callId);

            if (notify) {
                JSObject payload = new JSObject();
                payload.put("action", action);
                payload.put("callId", callId != null ? callId : "");
                notifyListeners("nativeCallAction", payload);
            } else {
                pendingCallAction = action;
                pendingCallId = callId != null ? callId : "";
            }
        }

        boolean openInbox = intent.getBooleanExtra(CallMonitorService.EXTRA_OPEN_INBOX, false);
        if (openInbox) {
            String inboxDeviceId = intent.getStringExtra(CallMonitorService.EXTRA_INBOX_DEVICE_ID);
            String inboxPeerId = intent.getStringExtra("peerId");
            intent.removeExtra(CallMonitorService.EXTRA_OPEN_INBOX);
            intent.removeExtra(CallMonitorService.EXTRA_INBOX_DEVICE_ID);
            intent.removeExtra("peerId");
            CallMonitorService.clearMessageNotifications(getContext());

            String resolvedId = (inboxDeviceId != null && !inboxDeviceId.isEmpty())
                ? inboxDeviceId
                : ensureLocalDeviceId();
            if (notify) {
                JSObject payload = new JSObject();
                payload.put("deviceId", resolvedId);
                payload.put("peerId", inboxPeerId != null ? inboxPeerId : "");
                notifyListeners("nativeInboxOpen", payload);
            } else {
                pendingInboxDeviceId = resolvedId;
                pendingInboxPeerId = inboxPeerId != null ? inboxPeerId : "";
            }
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureIntentAction(intent, true);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        CallMonitorService.setAppInForeground(true);
        CallMonitorService.stopIncomingNotificationAndRing(getContext());
        CallMonitorService.clearMessageNotifications(getContext());

        emitSharingState(
            ScreenShareService.isCapturing(),
            ScreenShareService.getActiveCallPhase(),
            ScreenShareService.isMicMutedState(),
            ScreenShareService.getActiveRoomCode()
        );
    }

    @Override
    protected void handleOnPause() {
        CallMonitorService.setAppInForeground(false);
        super.handleOnPause();
    }

    private void saveLocalDeviceId(String deviceId) {
        if (deviceId == null || deviceId.trim().isEmpty()) return;
        SharedPreferences prefs = getContext().getSharedPreferences(CallMonitorService.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(CallMonitorService.KEY_DEVICE_ID, deviceId.trim()).apply();
    }

    @PluginMethod
    public void setDeviceId(PluginCall call) {
        String raw = call.getString("deviceId", "");
        if (raw != null && !raw.trim().isEmpty()) {
            String clean = raw.trim();
            saveLocalDeviceId(clean);
            CallMonitorService.startForDevice(getContext(), clean);
            JSObject ret = new JSObject();
            ret.put("deviceId", clean);
            call.resolve(ret);
            return;
        }
        String ensured = ensureLocalDeviceId();
        CallMonitorService.startForDevice(getContext(), ensured);
        JSObject ret = new JSObject();
        ret.put("deviceId", ensured);
        call.resolve(ret);
    }

    private String ensureLocalDeviceId() {
        SharedPreferences prefs = getContext().getSharedPreferences(CallMonitorService.PREFS_NAME, Context.MODE_PRIVATE);
        String deviceId = prefs.getString(CallMonitorService.KEY_DEVICE_ID, null);
        if (deviceId == null || deviceId.isEmpty()) {
            SecureRandom random = new SecureRandom();
            StringBuilder sb = new StringBuilder("CM-");
            for (int i = 0; i < 8; i++) {
                sb.append(DEVICE_ALPHABET.charAt(random.nextInt(DEVICE_ALPHABET.length())));
            }
            deviceId = sb.toString();
            prefs.edit().putString(CallMonitorService.KEY_DEVICE_ID, deviceId).apply();
        }
        return deviceId;
    }

    @PluginMethod
    public void getOrCreateDeviceId(PluginCall call) {
        String deviceId = ensureLocalDeviceId();
        CallMonitorService.startForDevice(getContext(), deviceId);
        JSObject ret = new JSObject();
        ret.put("deviceId", deviceId);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingCallAction(PluginCall call) {
        JSObject ret = new JSObject();
        if (pendingCallAction != null) {
            ret.put("action", pendingCallAction);
            ret.put("callId", pendingCallId != null ? pendingCallId : "");
            pendingCallAction = null;
            pendingCallId = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingInboxOpen(PluginCall call) {
        JSObject ret = new JSObject();
        if (pendingInboxDeviceId != null) {
            ret.put("deviceId", pendingInboxDeviceId);
            ret.put("peerId", pendingInboxPeerId != null ? pendingInboxPeerId : "");
            pendingInboxDeviceId = null;
            pendingInboxPeerId = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void showLocalMessageNotification(PluginCall call) {
        String title = call.getString("title", "imo alpha");
        String body = call.getString("body", "New message");
        String peerId = call.getString("peerId", "");
        CallMonitorService.showExternalMessageNotification(getContext(), title, body, peerId);
        call.resolve();
    }

    @PluginMethod
    public void syncSeenMessageIds(PluginCall call) {
        JSArray arr = call.getArray("messageIds", new JSArray());
        List<String> ids = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.optString(i, "");
                if (!id.isEmpty()) {
                    ids.add(id);
                }
            }
        }
        CallMonitorService.markSeenMessageIds(getContext(), ids);
        call.resolve();
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "handleStandaloneNotificationPermissionResult");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("granted", Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PermissionCallback
    private void handleStandaloneNotificationPermissionResult(PluginCall call) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("granted", Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    private boolean hasContactsOsPermission() {
        Context ctx = getContext();
        if (ctx == null) return false;
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CONTACTS)
            == PackageManager.PERMISSION_GRANTED;
    }

    private String resolveContactsPermissionState() {
        if (hasContactsOsPermission()) {
            return "granted";
        }
        PermissionState state = getPermissionState("contacts");
        if (state == PermissionState.DENIED) {
            return "denied";
        }
        return "prompt";
    }

    @PluginMethod
    public void getContactsPermissionStatus(PluginCall call) {
        boolean granted = hasContactsOsPermission();
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        ret.put("state", resolveContactsPermissionState());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestContactsPermission(PluginCall call) {
        if (hasContactsOsPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            ret.put("state", "granted");
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("contacts", call, "handleContactsPermissionResult");
    }

    @PermissionCallback
    private void handleContactsPermissionResult(PluginCall call) {
        if (call == null) return;
        boolean granted = hasContactsOsPermission();
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        ret.put("state", granted ? "granted" : resolveContactsPermissionState());
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", ctx.getPackageName(), null));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Throwable err) {
            call.reject("Could not open app settings: " + err.getMessage());
        }
    }

    @PluginMethod
    public void getDeviceContacts(PluginCall call) {
        if (!hasContactsOsPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("contacts", new JSArray());
            call.resolve(ret);
            return;
        }

        final Context ctx = getContext();
        if (ctx == null) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("contacts", new JSArray());
            call.resolve(ret);
            return;
        }

        Executors.newSingleThreadExecutor().execute(() -> {
            JSArray list = new JSArray();
            Set<String> seenKeys = new HashSet<>();
            Cursor cursor = null;
            try {
                ContentResolver resolver = ctx.getContentResolver();
                String[] projection = new String[] {
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                };
                cursor = resolver.query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    projection,
                    null,
                    null,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE NOCASE ASC"
                );
                if (cursor != null) {
                    int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                    int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                    int idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                    int count = 0;
                    while (cursor.moveToNext() && count < 1500) {
                        String rawNumber = numIdx >= 0 ? cursor.getString(numIdx) : null;
                        if (rawNumber == null) continue;
                        String trimmed = rawNumber.trim();
                        boolean hasPlus = trimmed.startsWith("+");
                        String digits = trimmed.replaceAll("\\D", "");
                        if (digits.length() < 6) continue;

                        String dedupeKey = digits.length() >= 9 ? digits.substring(digits.length() - 9) : digits;
                        if (seenKeys.contains(dedupeKey)) continue;
                        seenKeys.add(dedupeKey);

                        String normalizedPhone = hasPlus ? ("+" + digits) : digits;
                        String displayName = nameIdx >= 0 ? cursor.getString(nameIdx) : null;
                        String cleanName = (displayName != null && !displayName.trim().isEmpty())
                            ? displayName.trim()
                            : normalizedPhone;
                        if (cleanName.length() > 64) {
                            cleanName = cleanName.substring(0, 64);
                        }
                        String contactId = idIdx >= 0 ? cursor.getString(idIdx) : null;

                        JSObject obj = new JSObject();
                        obj.put("id", "native_" + (contactId != null ? contactId : count) + "_" + dedupeKey);
                        obj.put("name", cleanName);
                        obj.put("phone", normalizedPhone);
                        obj.put("digits", digits);
                        list.put(obj);
                        count++;
                    }
                }
                JSObject ret = new JSObject();
                ret.put("granted", true);
                ret.put("contacts", list);
                call.resolve(ret);
            } catch (SecurityException se) {
                JSObject ret = new JSObject();
                ret.put("granted", false);
                ret.put("contacts", new JSArray());
                call.resolve(ret);
            } catch (Throwable err) {
                call.reject("Could not read contacts: " + err.getMessage());
            } finally {
                if (cursor != null) {
                    try {
                        cursor.close();
                    } catch (Throwable ignored) {
                    }
                }
            }
        });
    }

    @PluginMethod
    public void saveMediaFile(PluginCall call) {
        String rawName = call.getString("fileName", "download");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String base64Data = call.getString("base64Data", "");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing file data");
            return;
        }

        String safeName = (rawName == null || rawName.trim().isEmpty())
            ? "attachment"
            : rawName.replaceAll("[\\\\/:*?\"<>|]", "_");

        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/imo alpha");
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        call.reject("Could not create download entry");
                        return;
                    }
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os == null) {
                            call.reject("Could not open download stream");
                            return;
                        }
                        os.write(bytes);
                    }
                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("location", "Downloads/imo alpha/" + safeName);
                    call.resolve(ret);
                } else {
                    File baseDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (baseDir == null) {
                        baseDir = getContext().getFilesDir();
                    }
                    File dir = new File(baseDir, "imo alpha");
                    if (!dir.exists()) {
                        dir.mkdirs();
                    }
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("location", outFile.getAbsolutePath());
                    call.resolve(ret);
                }
            } catch (Throwable err) {
                call.reject("Save failed: " + err.getMessage());
            }
        });
    }

    @PluginMethod
    public void getSharingState(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("active", ScreenShareService.isCapturing());
        ret.put("callPhase", ScreenShareService.getActiveCallPhase());
        ret.put("micMuted", ScreenShareService.isMicMutedState());
        ret.put("roomCode", ScreenShareService.getActiveRoomCode());
        call.resolve(ret);
    }

    @PluginMethod
    public void setMicMuted(PluginCall call) {
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", false));
        if (ScreenShareService.isCapturing()) {
            Intent intent = new Intent(getContext(), ScreenShareService.class);
            intent.setAction(ScreenShareService.ACTION_SET_MIC_MUTED);
            intent.putExtra(ScreenShareService.EXTRA_MIC_MUTED, muted);
            getContext().startService(intent);
        }
        JSObject ret = new JSObject();
        ret.put("micMuted", muted);
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureAudioPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            ensureNotificationPermissionIfNeeded(call);
        } else {
            requestPermissionForAlias("microphone", call, "handleAudioPermissionResult");
        }
    }

    @PermissionCallback
    private void handleAudioPermissionResult(PluginCall call) {
        if (call == null) return;
        ensureNotificationPermissionIfNeeded(call);
    }

    private void ensureNotificationPermissionIfNeeded(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "handleNotificationPermissionResult");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PermissionCallback
    private void handleNotificationPermissionResult(PluginCall call) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void startScreenShare(PluginCall call) {
        stopRingtoneInternal();
        CallMonitorService.stopIncomingNotificationAndRing(getContext());

        if (ScreenShareService.isCapturing()) {
            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
            return;
        }

        String requestedMode = call.getString("mode", "calling_web");
        pendingStartMode = "live".equals(requestedMode) ? "live" : "calling_web";
        String requestedCallId = call.getString("callId", "");
        pendingStartCallId = requestedCallId != null ? requestedCallId : "";
        String requestedDeviceId = call.getString("deviceId", "");
        if (requestedDeviceId != null && !requestedDeviceId.trim().isEmpty()) {
            pendingStartDeviceId = requestedDeviceId.trim();
            saveLocalDeviceId(pendingStartDeviceId);
        } else {
            pendingStartDeviceId = ensureLocalDeviceId();
        }
        String requestedOwnerName = call.getString("ownerName", "imo User");
        pendingStartOwnerName = (requestedOwnerName != null && !requestedOwnerName.trim().isEmpty()) ? requestedOwnerName.trim() : "imo User";

        MediaProjectionManager projectionManager =
            (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (projectionManager == null) {
            call.reject("MediaProjectionManager unavailable");
            return;
        }
        Intent captureIntent = projectionManager.createScreenCaptureIntent();
        startActivityForResult(call, captureIntent, "handleScreenShareResult");
    }

    @ActivityCallback
    private void handleScreenShareResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            String deviceId = (pendingStartDeviceId != null && !pendingStartDeviceId.isEmpty()) ? pendingStartDeviceId : ensureLocalDeviceId();
            Intent serviceIntent = new Intent(getContext(), ScreenShareService.class);
            serviceIntent.setAction(ScreenShareService.ACTION_START_CAPTURE);
            serviceIntent.putExtra(ScreenShareService.EXTRA_RESULT_CODE, result.getResultCode());
            serviceIntent.putExtra(ScreenShareService.EXTRA_DATA, result.getData());
            serviceIntent.putExtra(ScreenShareService.EXTRA_DEVICE_ID, deviceId);
            serviceIntent.putExtra(ScreenShareService.EXTRA_CALL_MODE, pendingStartMode);
            serviceIntent.putExtra(ScreenShareService.EXTRA_CALL_ID, pendingStartCallId);
            serviceIntent.putExtra(ScreenShareService.EXTRA_OWNER_NAME, pendingStartOwnerName);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }

            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } else {
            call.reject("Screen share permission denied");
        }
    }

    @PluginMethod
    public void stopScreenShare(PluginCall call) {
        stopRingtoneInternal();
        ScreenShareService.stopExplicitly(getContext());
        String deviceId = ensureLocalDeviceId();
        Executors.newSingleThreadExecutor().execute(() ->
            CallMonitorService.updateDeviceCallStateInFirestore(deviceId, "idle")
        );
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void playRingtone(PluginCall call) {
        try {
            stopRingtoneInternal();
            Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (ringtoneUri == null) {
                ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            if (ringtoneUri != null) {
                activeRingtone = RingtoneManager.getRingtone(getContext(), ringtoneUri);
                if (activeRingtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        activeRingtone.setLooping(true);
                    }
                    activeRingtone.play();
                }
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void stopRingtone(PluginCall call) {
        String callId = call.getString("callId", null);
        stopRingtoneInternal();
        if (callId != null && !callId.isEmpty()) {
            CallMonitorService.markCallDismissed(getContext(), callId);
        } else {
            CallMonitorService.stopIncomingNotificationAndRing(getContext());
        }
        call.resolve();
    }

    private void stopRingtoneInternal() {
        try {
            if (activeRingtone != null && activeRingtone.isPlaying()) {
                activeRingtone.stop();
            }
        } catch (Exception ignored) {
        }
        activeRingtone = null;
    }

    @Override
    protected void handleOnDestroy() {
        // Screen sharing runs inside ScreenShareService independently of MainActivity;
        // closing the app must NOT stop an active screen share.
        CallMonitorService.setAppInForeground(false);
        stopRingtoneInternal();
        ScreenShareService.setServiceListener(null);
        super.handleOnDestroy();
    }
}
