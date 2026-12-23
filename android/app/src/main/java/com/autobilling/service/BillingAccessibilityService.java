package com.autobilling.service;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class BillingAccessibilityService extends AccessibilityService {

    private static final String TAG = "AutoBilling";
    private static boolean isServiceRunning = false;

    public static boolean isRunning() {
        return isServiceRunning;
    }

    private static final String ALIPAY_PACKAGE = "com.eg.android.AlipayGphone";
    private static final String WECHAT_PACKAGE = "com.tencent.mm";
    private static final String UNIONPAY_PACKAGE = "com.unionpay";
    private static final String DIDI_PACKAGE = "com.sdu.didi.psnger";
    private static final String DIDI_GLOBAL_PACKAGE = "com.didi.global.taximeter";

    // Broader amount pattern: catches more formats
    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
        "[\u00a5\uffe5]\\s*(\\d+\\.?\\d{0,2})" +
        "|\u4ed8\u6b3e\u91d1\u989d[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|\u8f6c\u8d26\u91d1\u989d[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|\u652f\u4ed8[\uff1a:]\\s*(\\d+\\.?\\d{0,2})" +
        "|\u5b9e\u4ed8[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|\u5b9e\u4ed8\u6b3e[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|\u603b\u8ba1[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|\u5408\u8ba1[\uff1a:\u00a5\uffe5 ]*\\s*(\\d+\\.?\\d{0,2})" +
        "|(\\d+\\.?\\d{0,2})\\s*\u5143"
    );

    private static final Pattern MERCHANT_PATTERN = Pattern.compile(
        "\u6536\u6b3e\u65b9[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u5546\u6237[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u5546\u54c1\u8bf4\u660e[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u4ed8\u6b3e\u7ed9[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u8f6c\u7ed9[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u6536\u6b3e\u4eba[\uff1a:]\\s*(.+?)(?:\\n|$)" +
        "|\u5907\u6ce8[\uff1a:]\\s*(.+?)(?:\\n|$)"
    );

    public static final String ACTION_TRANSACTION_CAPTURED = "com.autobilling.TRANSACTION_CAPTURED";
    public static final String EXTRA_TRANSACTION_DATA = "transaction_data";

    private String visiblePayment = "";

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        String pkg = String.valueOf(event.getPackageName());
        if (!ALIPAY_PACKAGE.equals(pkg) && !WECHAT_PACKAGE.equals(pkg)) return;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;
        try {
            if (!pkg.contentEquals(String.valueOf(root.getPackageName()))) return;
            String text = getAllText(root);
            if (text.isEmpty()) return;
            if (!containsAny(text, "支付成功", "付款成功", "交易成功", "支付完成", "扣款成功")
                    || containsAny(text, "验证码", "密码", "退款", "取消支付", "支付失败", "等待付款", "聊天记录")) {
                visiblePayment = "";
                return;
            }
            TransactionInfo info = extractTransactionInfo(root, pkg);
            if (info == null) return;
            String key = pkg + ":" + root.getWindowId() + ":" + info.amount + ":" + info.merchant;
            if (!key.equals(visiblePayment)) {
                visiblePayment = key;
                broadcastTransaction(info);
            }
        } finally {
            root.recycle();
        }
    }

    @Override
    public void onInterrupt() {
        Log.w(TAG, "Service interrupted");
        isServiceRunning = false;
    }

    @Override
    public void onDestroy() {
        Log.w(TAG, "Accessibility service destroyed");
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
        info.packageNames = new String[]{WECHAT_PACKAGE, ALIPAY_PACKAGE};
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

    private boolean containsAny(String text, String... keywords) {
        for (String keyword : keywords) {
            if (text.contains(keyword)) return true;
        }
        return false;
    }

    private String getAllText(AccessibilityNodeInfo node) {
        StringBuilder sb = new StringBuilder();
        collectText(node, sb);
        return sb.toString();
    }

    private void collectText(AccessibilityNodeInfo node, StringBuilder sb) {
        if (node == null) return;
        if (node.isPassword() || node.isEditable()) return;
        CharSequence text = node.getText();
        if (text != null && text.length() > 0) {
            sb.append(text).append("\n");
        }
        CharSequence desc = node.getContentDescription();
        if (desc != null && desc.length() > 0) {
            sb.append(desc).append("\n");
        }
        // Also check view-id resource names for hints
        CharSequence viewId = node.getViewIdResourceName();
        if (viewId != null && viewId.length() > 0) {
            sb.append(viewId).append("\n");
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectText(child, sb);
                child.recycle();
            }
        }
    }

    private TransactionInfo extractTransactionInfo(AccessibilityNodeInfo root, String packageName) {
        String allText = getAllText(root);
        TransactionInfo info = new TransactionInfo();
        info.platform = getPlatformName(packageName);

        Matcher amountMatcher = AMOUNT_PATTERN.matcher(allText);
        if (amountMatcher.find()) {
            for (int i = 1; i <= amountMatcher.groupCount(); i++) {
                String group = amountMatcher.group(i);
                if (group != null && !group.isEmpty()) {
                    try {
                        info.amount = Double.parseDouble(group);
                        break;
                    } catch (NumberFormatException ignored) {}
                }
            }
        }

        if (info.amount <= 0) return null;

        // Reject suspiciously large amounts (likely not real payments)
        if (info.amount > 99999) return null;

        Matcher merchantMatcher = MERCHANT_PATTERN.matcher(allText);
        if (merchantMatcher.find()) {
            for (int i = 1; i <= merchantMatcher.groupCount(); i++) {
                String group = merchantMatcher.group(i);
                if (group != null && !group.isEmpty()) {
                    info.merchant = group.trim();
                    break;
                }
            }
        }
        if (info.merchant.isEmpty()) {
            info.merchant = "unknown";
        }

        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        info.date = sdf.format(new Date());
        sdf = new SimpleDateFormat("HH:mm:ss", Locale.US);
        info.time = sdf.format(new Date());

        return info;
    }

    private String getPlatformName(String packageName) {
        if (ALIPAY_PACKAGE.equals(packageName)) return "alipay";
        if (WECHAT_PACKAGE.equals(packageName)) return "wechat";
        if (UNIONPAY_PACKAGE.equals(packageName)) return "unionpay";
        if (DIDI_PACKAGE.equals(packageName) || DIDI_GLOBAL_PACKAGE.equals(packageName)) return "didi";
        // Try to guess from package name
        if (packageName.contains("alipay") || packageName.contains("pay")) return "alipay";
        if (packageName.contains("wechat") || packageName.contains("tencent")) return "wechat";
        if (packageName.contains("union") || packageName.contains("bank")) return "bank";
        if (packageName.contains("wallet") || packageName.contains("finance")) return "wallet";
        return "auto";
    }

    private void broadcastTransaction(TransactionInfo info) {
        Intent intent = new Intent(ACTION_TRANSACTION_CAPTURED);
        intent.setPackage(getPackageName());
        Bundle bundle = new Bundle();
        bundle.putDouble("amount", info.amount);
        bundle.putString("merchant", info.merchant);
        bundle.putString("date", info.date);
        bundle.putString("time", info.time);
        bundle.putString("platform", info.platform);
        bundle.putString("type", info.type);
        bundle.putString("counterparty", info.counterparty);
        bundle.putString("source", "accessibility");
        intent.putExtra(EXTRA_TRANSACTION_DATA, bundle);
        sendBroadcast(intent);
    }

    private static class TransactionInfo {
        double amount = 0;
        String merchant = "";
        String date = "";
        String time = "";
        String platform = "";
        String scenario = "";
        String type = "expense";
        String counterparty = "";
    }
}
