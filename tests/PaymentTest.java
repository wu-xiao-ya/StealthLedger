package com.autobilling.service;

import static com.autobilling.service.PaymentRecognizer.*;

public final class PaymentTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static void replay(String pkg, String sender, String platform, String label) {
        String receipt = "支付成功\n原价 35 元\n实付\n￥27.00\n优惠 8 元\n完成";
        String merchant = "\n收款方：测试店";
        String reference = "\n" + label + "：123456789010";
        Payment result = screen(pkg, receipt);
        check(result.cents == 2700 && result.reason.isEmpty() && result.merchant.equals("unknown"), "实付优先");
        check(screen(pkg, "支付成功\n￥1,234.56").cents == 123456, "千分位");
        check(screen(pkg, "支付成功\n实付：0元 原价35元") == null, "零元");
        check(screen(pkg, "支付成功\n￥1.234") == null, "小数位");
        check(screen(pkg, "支付成功\n实付：10元 实付：11元").reason.contains("不一致"), "实付冲突");
        for (String blocked : new String[]{"聊天记录", "交易详情", "账单详情", "支付失败", "已取消", "广告"}) {
            check(screen(pkg, blocked + "\n" + receipt) == null, blocked);
            check(notification(pkg, sender, blocked + receipt) == null, blocked);
        }

        Payment notice = notification(pkg, sender, receipt + merchant + reference);
        check(notice.cents == 2700 && notice.type.equals("expense") && notice.reason.isEmpty(), "通知直接入账");
        check(notice.external.equals(platform + ":sha256:" + digest(platform + ":123456789010")), "交易号摘要");
        check(notification(pkg, sender, "支付成功 30元").reason.contains("场景"), "缺少场景");
        check(notification(pkg, sender, "付款金额：30元").reason.contains("状态"), "缺少状态");
        check(notification(pkg, "同学", "支付成功 30元") == null, "聊天消息");
        check(notification(pkg, "同学", "微信支付凭证 支付成功 30元") == null, "聊天转发");
        check(notification(pkg, sender, "优惠券 30元") == null, "营销通知");
        check(notification(pkg, sender, "退款成功 30元").reason.contains("退款待关联"), "退款");
        check(notification(pkg, sender, "收款成功 30元").type.equals("income"), "收入");

        Pages pages = new Pages();
        check(pages.observe(pkg, receipt, 0) != null && pages.session.isEmpty(), "直接进入结果页");
        String page = pages.pageId;
        for (int i = 1; i <= 20; i++) {
            check(pages.observe(pkg, receipt, i) == null, "刷新重复");
        }
        Payment enriched = pages.observe(pkg, receipt + merchant + reference, 50);
        check(enriched.merchant.equals("测试店") && page.equals(pages.pageId), "补全商户");
        check(enriched.external.equals(notice.external), "通知与页面关联");
        check(pages.observe(pkg, receipt, 51) == null, "刷新不丢字段");
        for (int i = 1; i <= 2; i++) {
            String last = pages.session;
            check(pages.observe(pkg, "确认付款", 100 * i) == null, "预付款");
            check(pages.observe(pkg, receipt, 100 * i + 1) != null && !pages.session.isEmpty()
                    && !pages.session.equals(last), "独立付款");
        }
    }

    public static void main(String[] args) {
        replay(WECHAT, "微信支付", "wechat", "交易单号");
        replay(ALIPAY, "支付宝", "alipay", "支付宝交易号");
        check(screen("other", "支付成功 30元") == null, "包名过滤");
        System.out.println("Payment recognition checks passed for WeChat and Alipay");
    }
}
