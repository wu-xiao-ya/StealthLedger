package com.autobilling.service;

import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class PaymentRecognizer {
    static final String WECHAT = "com.tencent.mm";
    static final String ALIPAY = "com.eg.android.AlipayGphone";

    private enum Channel {
        WX("wechat", "微信支付|微信收款助手|微信支付凭证|微信支付通知",
                "微信支付成功|微信支付凭证|支付凭证|付款凭证|微信支付分扣款成功",
                "微信支付单号|交易单号|交易号"),
        ALI("alipay", "支付宝|支付宝支付|支付宝交易提醒|支付宝到账通知|支付宝扣款通知",
                "支付宝支付成功|支付宝交易成功|支付宝扣款成功|支付结果|交易提醒|消费支出",
                "支付宝交易号|交易号|交易订单号");

        final String platform;
        final Pattern sender;
        final Pattern scene;
        final Pattern reference;

        Channel(String platform, String sender, String scene, String reference) {
            this.platform = platform;
            this.sender = Pattern.compile(sender + "|支付成功|付款成功|扣款成功|交易成功|支付通知|扣款通知|退款成功|收款成功");
            this.scene = Pattern.compile(scene);
            this.reference = Pattern.compile("(?<!商户)(?:" + reference + ")[:\\s]*([a-zA-Z0-9_-]{6,80})(?![a-zA-Z0-9_*-])");
        }
    }

    private static final Pattern EXCLUDE = Pattern.compile(
            "验证码|聊天记录|发送消息|按住说话|群聊|条新消息|交易记录|账单详情|交易详情|历史账单|全部账单|月账单|账单明细|历史详情|"
            + "失败|已取消|取消支付|取消付款|付款取消|交易关闭|未支付|未付款|待付款|等待付款|处理中|"
            + "广告|立即领取|点击领取|领取红包|领取优惠券|限时抢购|支付成功后|付款成功后|模拟支付");
    private static final Pattern START = Pattern.compile("确认付款|确认支付|输入支付密码|请输入付款密码|正在支付|支付中|立即支付");
    private static final Pattern SUCCESS = Pattern.compile("支付成功|付款成功|交易成功|扣款成功|支付完成|已支付|已付款|已扣款|消费支出");
    private static final Pattern INCOME = Pattern.compile("收款成功|收款到账|已到账|到账通知|已收到转账|向你付款");
    private static final Pattern REFUND = Pattern.compile("退款成功|退款到账|已退款");
    private static final Pattern DIRECTION = Pattern.compile("付款|扣款|支付成功|支付完成|已支付|消费支出|实付|收款方|收款人");
    private static final Pattern CONTEXT = Pattern.compile("支付凭证|扣款通知|支付通知|付款金额|支付金额|扣款金额|收款方|商户名称|实付");
    private static final Pattern MERCHANT = Pattern.compile(
            "(?:收款方|收款人|商户名称|商家名称|商户|商家|付款给|交易对方|对方|付款方|付款人)[:\\s]+"
            + "([^\\n，,。;；¥]{1,60}?)(?=$|[\\n，,。;；¥]|\\s+(?:支付|付款|实付|扣款|交易|原价|金额|订单|已付))");
    private static final Pattern PAID_TO = Pattern.compile("(?:向|在)([^\\n，,。:¥]{1,40}?)(?:已)?(?:成功)?(?:支付|付款|消费)");
    private static final String NUMBER = "(?:\\d{1,3}(?:,\\d{3}){1,3}|\\d{1,11})(?:\\.\\d{1,2})?(?!\\d|[.,]\\d)";
    private static final Pattern MONEY = Pattern.compile(
            "(?:(实付(?:款|金额)?|实际支付(?:金额)?|实际付款|实际扣款|付款金额|支付金额|扣款金额|收款金额|退款金额|"
            + "已付款|已支付|已扣款|原价|原金额|优惠券?|已优惠|立减|折扣|余额|订单金额|商品金额|合计|总计|支付|付款|扣款|消费)"
            + "[:\\s]*|(?<![\\d.,-]))(¥\\s*)?(" + NUMBER + ")\\s*(元)?");

    static final class Payment {
        final String platform;
        final String type;
        final long cents;
        final String merchant;
        final String external;
        final String reason;

        Payment(String platform, String type, long cents, String merchant, String external, String reason) {
            this.platform = platform;
            this.type = type;
            this.cents = cents;
            this.merchant = merchant;
            this.external = external;
            this.reason = reason;
        }
    }

    static Payment screen(String pkg, String text) {
        return parse(pkg, "", text, false);
    }

    static Payment notification(String pkg, String title, String body) {
        return parse(pkg, title.trim(), title + "\n" + body, true);
    }

    private static Payment parse(String pkg, String title, String raw, boolean notification) {
        Channel channel = WECHAT.equals(pkg) ? Channel.WX : ALIPAY.equals(pkg) ? Channel.ALI : null;
        if (channel == null) return null;
        String text = raw.replace('￥', '¥').replace('：', ':').replace('\u00a0', ' ').trim();
        if (EXCLUDE.matcher(text).find() || START.matcher(text).find() || text.contains("密码")) return null;
        boolean scene = channel.scene.matcher(text).find();
        boolean context = CONTEXT.matcher(text).find();
        boolean official = channel.sender.matcher(title).matches();
        boolean refund = REFUND.matcher(text).find();
        boolean income = INCOME.matcher(text).find();
        boolean outgoing = SUCCESS.matcher(text).find();
        if (text.contains("退款") && !refund) return null;
        if (notification) {
            if (!official && !title.isEmpty() && !channel.scene.matcher(title).matches()) return null;
            if (!outgoing && !income && !refund && !context && !scene) return null;
        } else {
            if (!outgoing && !income && !refund) return null;
            if (!scene && !context && !text.matches("(?s)^(?:支付成功|付款成功|交易成功|扣款成功|支付完成|收款成功|退款成功).*")
                    && !text.contains("完成") && !text.contains("返回商家")) return null;
        }

        long cents = 0;
        int priority = 0;
        boolean conflict = false;
        Matcher money = MONEY.matcher(text);
        while (money.find()) {
            String label = money.group(1);
            int rank;
            if (label == null) {
                if (money.group(2) == null && money.group(4) == null) continue;
                rank = 1;
            } else if (label.matches("原价|原金额|优惠券?|已优惠|立减|折扣|余额|订单金额|商品金额|合计|总计")) {
                continue;
            } else if (label.startsWith("实")) {
                rank = 3;
            } else {
                rank = 2;
            }
            if (rank < priority) continue;
            String amount = money.group(3).replace(",", "");
            if (amount.split("\\.")[0].length() > 11) return null;
            long value = new java.math.BigDecimal(amount).movePointRight(2).longValueExact();
            if (rank == priority) {
                conflict |= value != cents;
            } else {
                priority = rank;
                cents = value;
                conflict = false;
            }
        }
        if (cents <= 0) return null;
        Matcher merchantMatch = MERCHANT.matcher(text);
        Matcher paidTo = PAID_TO.matcher(text);
        boolean namedPayment = paidTo.find();
        String merchant = merchantMatch.find() ? merchantMatch.group(1).trim()
                : namedPayment ? paidTo.group(1).trim() : "unknown";
        if (merchant.isEmpty() || merchant.matches(".*(?:实付|交易单号|支付金额|支付成功|订单号|付款金额|\\d{10}).*")) {
            merchant = "unknown";
        }
        Matcher reference = channel.reference.matcher(text);
        String external = reference.find() ? channel.platform + ":sha256:"
                + digest(channel.platform + ":" + reference.group(1)) : "";
        String reason = "";
        if (conflict) reason = "多个付款金额不一致";
        else if (refund) reason = "退款待关联，请核对原支出";
        else if (income && outgoing) reason = "收支方向冲突";
        else if (!outgoing && !income && !refund) reason = "通知缺少明确成功状态";
        else if (!income && !refund && !DIRECTION.matcher(text).find()) reason = "交易方向不明确";
        else if (notification && (!official || !(scene || context || income || refund
                || !external.isEmpty() || text.contains("扣款成功") || namedPayment))) {
            reason = "通知缺少明确交易场景";
        }
        String type = refund || income ? "income" : "expense";
        return new Payment(channel.platform, type, cents, merchant, external, reason);
    }

    static String digest(String value) {
        try {
            byte[] bytes = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder hash = new StringBuilder(64);
            for (byte b : bytes) {
                hash.append(Character.forDigit((b & 255) >>> 4, 16));
                hash.append(Character.forDigit(b & 15, 16));
            }
            return hash.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static final class Pages {
        private String pkg = "";
        private long started = -1;
        private Payment previous;
        String pageId = "";
        String session = "";

        Payment observe(String current, String text, long now) {
            if (!current.equals(pkg)) {
                pkg = current;
                started = -1;
                previous = null;
            }
            if (text.trim().isEmpty()) return null;
            if (EXCLUDE.matcher(text).find()) {
                started = -1;
                previous = null;
                return null;
            }
            if (START.matcher(text).find()) {
                started = now;
                previous = null;
                return null;
            }
            Payment result = screen(pkg, text);
            if (result == null) {
                if (!SUCCESS.matcher(text).find() && !INCOME.matcher(text).find()
                        && !REFUND.matcher(text).find() && !text.contains("加载")) previous = null;
                return null;
            }
            if (previous == null || distinct(previous.external, result.external)
                    || distinct(previous.merchant, result.merchant) || !previous.type.equals(result.type)) {
                pageId = UUID.randomUUID().toString();
                session = started >= 0 && now - started < 120000 ? pageId : "";
                started = -1;
            } else {
                String merchant = result.merchant.equals("unknown") ? previous.merchant : result.merchant;
                String external = result.external.isEmpty() ? previous.external : result.external;
                String reason = result.reason;
                if (previous.cents != result.cents || previous.reason.equals("多个付款金额不一致")) {
                    reason = "多个付款金额不一致";
                }
                if (previous.cents == result.cents && previous.merchant.equals(merchant)
                        && previous.external.equals(external) && previous.reason.equals(reason)) return null;
                result = new Payment(result.platform, result.type, result.cents, merchant, external, reason);
            }
            previous = result;
            return result;
        }

        private boolean distinct(String a, String b) {
            return !a.isEmpty() && !b.isEmpty() && !"unknown".equals(a) && !"unknown".equals(b) && !a.equals(b);
        }
    }
}
