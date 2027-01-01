package com.imoalpha.app;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.lang.ref.WeakReference;
import java.util.concurrent.Executors;

/**
 * Full-screen lock-screen incoming call popup (imo / WhatsApp / Messenger style).
 * Launched via CallMonitorService's fullScreenIntent when a call arrives while
 * the app is closed, in the background, or on a locked screen.
 */
public class IncomingCallActivity extends Activity {

    private static WeakReference<IncomingCallActivity> activeInstance = null;

    private String deviceId = "";
    private String callerName = "NUSRAT JAHAN";
    private String callId = "";
    private ObjectAnimator pulseOuter;
    private ObjectAnimator pulseInner;

    public static void dismissIfActive() {
        WeakReference<IncomingCallActivity> ref = activeInstance;
        if (ref == null) return;
        final IncomingCallActivity act = ref.get();
        if (act != null && !act.isFinishing()) {
            act.runOnUiThread(() -> {
                try {
                    act.finish();
                } catch (Throwable ignored) {
                }
            });
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        ));
    }

    private void enableLockScreenDisplay() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(true);
                setTurnScreenOn(true);
            }
            Window window = getWindow();
            if (window != null) {
                int flags = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
                    flags |= WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD;
                }
                window.addFlags(flags);
                window.setStatusBarColor(Color.parseColor("#0B1628"));
                window.setNavigationBarColor(Color.parseColor("#080E1C"));
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        enableLockScreenDisplay();
        super.onCreate(savedInstanceState);
        activeInstance = new WeakReference<>(this);
        readCallExtras(getIntent());
        setContentView(buildCallUi());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readCallExtras(intent);
        setContentView(buildCallUi());
    }

    private void readCallExtras(Intent intent) {
        if (intent == null) return;
        String d = intent.getStringExtra(CallMonitorService.KEY_DEVICE_ID);
        String c = intent.getStringExtra("callerName");
        String cid = intent.getStringExtra(CallMonitorService.EXTRA_CALL_ID);
        if (d != null && !d.isEmpty()) deviceId = d;
        if (c != null && !c.isEmpty()) callerName = c;
        if (cid != null && !cid.isEmpty()) callId = cid;
    }

    private View buildCallUi() {
        FrameLayout root = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{
                Color.parseColor("#0F2347"),
                Color.parseColor("#0B1628"),
                Color.parseColor("#060B17")
            }
        );
        root.setBackground(bg);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(24), dp(72), dp(24), dp(56));

        // Top app badge
        TextView brand = new TextView(this);
        brand.setText("imo alpha • ইনকামিং ভিডিও কল");
        brand.setTextColor(Color.parseColor("#BAE6FD"));
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        brand.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        brand.setGravity(Gravity.CENTER);
        content.addView(brand);

        // Flexible spacer
        View topSpacer = new View(this);
        content.addView(topSpacer, new LinearLayout.LayoutParams(1, 0, 1f));

        // Pulsing avatar ring stack
        FrameLayout avatarWrap = new FrameLayout(this);
        int ringSize = dp(200);
        avatarWrap.setLayoutParams(new LinearLayout.LayoutParams(ringSize, ringSize));

        View outerRing = new View(this);
        GradientDrawable outerBg = new GradientDrawable();
        outerBg.setShape(GradientDrawable.OVAL);
        outerBg.setStroke(dp(2), Color.parseColor("#6638BDF8"));
        outerBg.setColor(Color.parseColor("#1438BDF8"));
        outerRing.setBackground(outerBg);
        FrameLayout.LayoutParams outerLp = new FrameLayout.LayoutParams(dp(170), dp(170), Gravity.CENTER);
        avatarWrap.addView(outerRing, outerLp);

        View innerRing = new View(this);
        GradientDrawable innerBg = new GradientDrawable();
        innerBg.setShape(GradientDrawable.OVAL);
        innerBg.setStroke(dp(2), Color.parseColor("#9938BDF8"));
        innerBg.setColor(Color.parseColor("#2238BDF8"));
        innerRing.setBackground(innerBg);
        FrameLayout.LayoutParams innerLp = new FrameLayout.LayoutParams(dp(136), dp(136), Gravity.CENTER);
        avatarWrap.addView(innerRing, innerLp);

        TextView avatarCircle = new TextView(this);
        GradientDrawable circleBg = new GradientDrawable();
        circleBg.setShape(GradientDrawable.OVAL);
        circleBg.setColor(Color.parseColor("#1E96FC"));
        circleBg.setStroke(dp(3), Color.parseColor("#FFFFFF"));
        avatarCircle.setBackground(circleBg);
        avatarCircle.setText(getInitials(callerName));
        avatarCircle.setTextColor(Color.WHITE);
        avatarCircle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 36);
        avatarCircle.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        avatarCircle.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams circleLp = new FrameLayout.LayoutParams(dp(112), dp(112), Gravity.CENTER);
        avatarWrap.addView(avatarCircle, circleLp);

        content.addView(avatarWrap);
        startPulse(outerRing, innerRing);

        // Caller name
        TextView nameView = new TextView(this);
        nameView.setText(callerName);
        nameView.setTextColor(Color.WHITE);
        nameView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        nameView.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        nameView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams nameLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        nameLp.topMargin = dp(24);
        content.addView(nameView, nameLp);

        // Subtitle
        TextView subView = new TextView(this);
        subView.setText("রিসিভ করলে স্ক্রিন শেয়ার সহ ভিডিও কল শুরু হবে");
        subView.setTextColor(Color.parseColor("#CBD5E1"));
        subView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        subView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dp(8);
        content.addView(subView, subLp);

        // Bottom flexible spacer
        View bottomSpacer = new View(this);
        content.addView(bottomSpacer, new LinearLayout.LayoutParams(1, 0, 1.3f));

        // Action row (Decline & Accept)
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER);

        LinearLayout declineCol = buildActionButton(
            Color.parseColor("#DC2626"),
            android.R.drawable.ic_menu_close_clear_cancel,
            "কাটুন",
            v -> handleDecline()
        );
        LinearLayout acceptCol = buildActionButton(
            Color.parseColor("#16A34A"),
            android.R.drawable.ic_menu_call,
            "রিসিভ",
            v -> handleAccept()
        );

        LinearLayout.LayoutParams declineLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        declineLp.rightMargin = dp(72);
        actions.addView(declineCol, declineLp);
        actions.addView(acceptCol);

        content.addView(actions);
        root.addView(content, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ));
        return root;
    }

    private LinearLayout buildActionButton(
        int circleColor,
        int iconResId,
        String label,
        View.OnClickListener listener
    ) {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);

        FrameLayout btn = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(circleColor);
        btn.setBackground(bg);
        btn.setElevation(dp(8));
        btn.setClickable(true);
        btn.setFocusable(true);
        btn.setOnClickListener(listener);

        ImageView icon = new ImageView(this);
        icon.setImageResource(iconResId);
        icon.setColorFilter(Color.WHITE);
        int iconSize = dp(30);
        btn.addView(icon, new FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER));

        int btnSize = dp(72);
        col.addView(btn, new LinearLayout.LayoutParams(btnSize, btnSize));

        TextView labelView = new TextView(this);
        labelView.setText(label);
        labelView.setTextColor(Color.WHITE);
        labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        labelView.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        labelLp.topMargin = dp(10);
        col.addView(labelView, labelLp);
        return col;
    }

    private void startPulse(View outer, View inner) {
        stopPulse();
        pulseOuter = ObjectAnimator.ofPropertyValuesHolder(
            outer,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.92f, 1.18f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.92f, 1.18f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 0.85f, 0.1f)
        );
        pulseOuter.setDuration(1400);
        pulseOuter.setRepeatCount(ValueAnimator.INFINITE);
        pulseOuter.setInterpolator(new AccelerateDecelerateInterpolator());
        pulseOuter.start();

        pulseInner = ObjectAnimator.ofPropertyValuesHolder(
            inner,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.95f, 1.10f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.95f, 1.10f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 0.95f, 0.25f)
        );
        pulseInner.setDuration(1100);
        pulseInner.setRepeatCount(ValueAnimator.INFINITE);
        pulseInner.setInterpolator(new AccelerateDecelerateInterpolator());
        pulseInner.start();
    }

    private void stopPulse() {
        if (pulseOuter != null) {
            pulseOuter.cancel();
            pulseOuter = null;
        }
        if (pulseInner != null) {
            pulseInner.cancel();
            pulseInner = null;
        }
    }

    private String getInitials(String name) {
        if (name == null || name.trim().isEmpty()) return "NJ";
        String[] parts = name.trim().split("\\s+");
        if (parts.length >= 2) {
            return (parts[0].substring(0, 1) + parts[1].substring(0, 1)).toUpperCase();
        }
        String single = parts[0];
        return single.substring(0, Math.min(2, single.length())).toUpperCase();
    }

    private void handleAccept() {
        CallMonitorService.markCallDismissed(this, callId);
        Intent launch = new Intent(this, MainActivity.class);
        launch.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        launch.putExtra(CallMonitorService.EXTRA_CALL_ACTION, CallMonitorService.ACTION_ACCEPT);
        launch.putExtra(CallMonitorService.EXTRA_CALL_ID, callId);

        Runnable openMain = () -> {
            try {
                startActivity(launch);
            } catch (Throwable ignored) {
            }
            finish();
        };

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
                if (km != null && km.isKeyguardLocked()) {
                    km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                        @Override
                        public void onDismissSucceeded() {
                            openMain.run();
                        }

                        @Override
                        public void onDismissCancelled() {
                            openMain.run();
                        }

                        @Override
                        public void onDismissError() {
                            openMain.run();
                        }
                    });
                    return;
                }
            }
        } catch (Throwable ignored) {
        }
        openMain.run();
    }

    private void handleDecline() {
        CallMonitorService.markCallDismissed(this, callId);
        final String targetDevice = deviceId;
        if (targetDevice != null && !targetDevice.isEmpty()) {
            Executors.newSingleThreadExecutor().execute(() ->
                CallMonitorService.updateDeviceCallStateInFirestore(targetDevice, "declined")
            );
        }
        finish();
    }

    @Override
    protected void onDestroy() {
        stopPulse();
        if (activeInstance != null && activeInstance.get() == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }
}
