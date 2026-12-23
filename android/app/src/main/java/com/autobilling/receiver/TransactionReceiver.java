package com.autobilling.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import android.os.Bundle;
import android.util.Log;

import com.autobilling.service.BillingAccessibilityService;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;

public class TransactionReceiver extends BroadcastReceiver {

    private static final String TAG = "AutoBilling-Receiver";
    private static final String DATA_FILE = "captured_transactions.json";
    public static volatile Runnable onQueued;

    private static android.util.AtomicFile queue(Context context) {
        return new android.util.AtomicFile(new File(context.getFilesDir(), DATA_FILE));
    }

    public static synchronized org.json.JSONArray pending(Context context) throws Exception {
        org.json.JSONArray items = new org.json.JSONArray();
        android.util.AtomicFile file = queue(context);
        if (!file.getBaseFile().exists() && !new File(file.getBaseFile() + ".bak").exists()) return items;
        try (BufferedReader reader = new BufferedReader(new java.io.InputStreamReader(file.openRead(), "UTF-8"))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.trim().isEmpty()) items.put(new JSONObject(line));
            }
        }
        return items;
    }

    // Same process for receiver and bridge. Retain events arriving between read and acknowledgement.
    public static synchronized void update(Context context, JSONObject append, org.json.JSONArray ids) throws Exception {
        org.json.JSONArray items = pending(context);
        java.util.HashSet<String> done = new java.util.HashSet<>();
        for (int i = 0; i < ids.length(); i++) done.add(ids.getString(i));
        if (append != null) items.put(append);
        android.util.AtomicFile file = queue(context);
        java.io.FileOutputStream out = file.startWrite();
        try {
            for (int i = 0; i < items.length(); i++) {
                JSONObject tx = items.getJSONObject(i);
                if (!done.contains(tx.getString("id"))) out.write((tx.toString() + "\n").getBytes("UTF-8"));
            }
            file.finishWrite(out);
        } catch (Exception e) {
            file.failWrite(out);
            throw e;
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!BillingAccessibilityService.ACTION_TRANSACTION_CAPTURED.equals(intent.getAction())) return;
        Bundle data = intent.getBundleExtra(BillingAccessibilityService.EXTRA_TRANSACTION_DATA);
        if (data == null || data.getDouble("amount") <= 0) return;
        try {
            JSONObject item = new JSONObject();
            item.put("id", java.util.UUID.randomUUID().toString());
            item.put("amount", data.getDouble("amount"));
            for (String k : new String[]{"merchant", "platform", "source", "date", "time", "type"}) {
                item.put(k, data.getString(k, ""));
            }
            update(context, item, new org.json.JSONArray());
            Runnable listener = onQueued;
            if (listener != null) listener.run();
        } catch (Exception e) {
            Log.e(TAG, "Capture queue write failed");
        }
    }
}
