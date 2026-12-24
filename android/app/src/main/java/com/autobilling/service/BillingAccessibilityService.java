package com.autobilling.service;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

public class BillingAccessibilityService extends AccessibilityService {
    private static final String TAG = "AutoBilling";
    private static boolean isServiceRunning;
    public static final String ACTION_TRANSACTION_CAPTURED = "com.autobilling.TRANSACTION_CAPTURED";
    public static final String EXTRA_TRANSACTION_DATA = "transaction_data";
    private final PaymentRecognizer.Pages pages = new PaymentRecognizer.Pages();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String checkedPage = "";

    public static boolean isRunning() {
        return isServiceRunning;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        String pkg = String.valueOf(event.getPackageName());
        if (PaymentRecognizer.WECHAT.equals(pkg) || PaymentRecognizer.ALIPAY.equals(pkg)) {
            inspect(pkg);
        }
    }

    private void inspect(String pkg) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;
        try {
            if (!pkg.contentEquals(String.valueOf(root.getPackageName()))) return;
            Snapshot snapshot = new Snapshot();
            snapshot.collect(root, 0);
            if (snapshot.truncated || snapshot.chat) return;
            PaymentRecognizer.Payment payment = pages.observe(pkg, snapshot.text.toString(), SystemClock.elapsedRealtime());
            if (payment == null) return;
            PaymentBroadcast.send(this, payment, "accessibility", pages.pageId, pages.session,
                    pages.pageId, System.currentTimeMillis());
            if (!checkedPage.equals(pages.pageId)) {
                checkedPage = pages.pageId;
                handler.removeCallbacksAndMessages(null);
                for (long delay : new long[]{250, 750, 1600}) {
                    handler.postDelayed(() -> inspect(pkg), delay);
                }
            }
        } finally {
            root.recycle();
        }
    }

    private static final class Snapshot {
        final StringBuilder text = new StringBuilder();
        int visited;
        boolean truncated;
        boolean chat;

        void collect(AccessibilityNodeInfo node, int depth) {
            if (depth > 48 || ++visited > 600) {
                truncated = true;
                return;
            }
            if (!node.isVisibleToUser() || node.isPassword()) return;
            if (node.isEditable()) {
                chat = true;
                return;
            }
            CharSequence value = node.getText();
            if (value == null || value.length() == 0) value = node.getContentDescription();
            if (value != null && value.length() > 0) {
                if (value.length() + text.length() > 16384) {
                    truncated = true;
                    return;
                }
                text.append(value).append('\n');
            }
            for (int i = 0; i < node.getChildCount() && !truncated && !chat; i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child == null) continue;
                try {
                    collect(child, depth + 1);
                } finally {
                    child.recycle();
                }
            }
        }
    }

    @Override
    public void onInterrupt() {
        Log.w(TAG, "Service interrupted");
        handler.removeCallbacksAndMessages(null);
        isServiceRunning = false;
    }

    @Override
    public void onDestroy() {
        Log.w(TAG, "Accessibility service destroyed");
        handler.removeCallbacksAndMessages(null);
        isServiceRunning = false;

        // Try to keep foreground service alive
        try {
            if (!BillingForegroundService.isRunning) {
                BillingForegroundService.start(this);
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not start foreground service on destroy", e);
        }

        super.onDestroy();
    }

    @Override
    protected boolean onGesture(int gestureId) {
        return super.onGesture(gestureId);
    }

    @Override
    public void onServiceConnected() {
        super.onServiceConnected();
        AccessibilityServiceInfo info = new AccessibilityServiceInfo();
        info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED | AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED;
        info.packageNames = new String[]{PaymentRecognizer.WECHAT, PaymentRecognizer.ALIPAY};
        info.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC;
        info.notificationTimeout = 120;
        setServiceInfo(info);
        isServiceRunning = true;

        // Start foreground service when accessibility service connects
        try {
            if (!BillingForegroundService.isRunning) {
                BillingForegroundService.start(this);
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not start foreground service on connect", e);
        }

        Log.i(TAG, "Accessibility service connected with enhanced detection");
    }

}
