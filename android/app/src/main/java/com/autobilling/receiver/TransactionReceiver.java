package com.autobilling.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import android.os.Bundle;
import android.util.Log;

import com.autobilling.service.BillingAccessibilityService;

import org.json.JSONObject;

import android.widget.Toast;

public class TransactionReceiver extends BroadcastReceiver {
    private static final String TAG = "AutoBilling-Receiver";
    public static volatile Runnable onQueued;
    private static CaptureQueue queue;

    private static synchronized CaptureQueue queue(Context context) {
        if (queue == null) queue = new CaptureQueue(context.getApplicationContext());
        return queue;
    }

    public static org.json.JSONArray pending(Context context) throws Exception {
        return queue(context).read();
    }

    public static void acknowledge(Context context, org.json.JSONArray ids) throws Exception {
        queue(context).acknowledge(ids);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!BillingAccessibilityService.ACTION_TRANSACTION_CAPTURED.equals(intent.getAction())) return;
        Bundle data = intent.getBundleExtra(BillingAccessibilityService.EXTRA_TRANSACTION_DATA);
        if (data == null || data.getDouble("amount") <= 0) return;
        try {
            JSONObject item = new JSONObject();
            item.put("id", java.util.UUID.randomUUID().toString());
            item.put("capturedAt", System.currentTimeMillis());
            item.put("amount", data.getDouble("amount"));
            for (String k : new String[]{"merchant", "platform", "source", "date", "time", "type", "session", "pageId", "external", "confidence", "reason", "eventKey"}) {
                if (data.containsKey(k)) item.put(k, data.getString(k, ""));
            }
            queue(context).open().execSQL("INSERT INTO inbox VALUES (?,?)",
                new Object[]{item.getString("id"), item.toString()});
        } catch (Exception e) {
            Log.e(TAG, "Capture queue write failed");
            Toast.makeText(context, "影记保存失败，请手动核对本次付款", Toast.LENGTH_LONG).show();
            return;
        }
        try {
            Runnable listener = onQueued;
            if (listener != null) listener.run();
        } catch (RuntimeException e) {
            Log.w(TAG, "UI unavailable; event retained");
        }
    }
}
