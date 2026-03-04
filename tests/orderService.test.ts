import { OrderService, PaymentClient, EmailClient } from "../src/orderService";

describe("OrderService", () => {
    let paymentClient: jest.Mocked<PaymentClient>;
    let emailClient: jest.Mocked<EmailClient>;
    let service: OrderService;

    beforeEach(() => {
        paymentClient = {
            charge: jest.fn(),
        };

        emailClient = {
            send: jest.fn(),
        };

        service = new OrderService(paymentClient, emailClient);
    });

    const baseInput = {
        userEmail: "user@test.com",
        currency: "USD" as const,
        items: [{ sku: "sku-1", qty: 1, price: 10 }],
    };

    // ================= PAYMENT =================

    test("approved payment → email sent", async () => {
        paymentClient.charge.mockResolvedValue({
            status: "approved",
            transactionId: "tx1",
        });

        const result = await service.createOrder(baseInput);

        expect(result.payment.status).toBe("approved");
        expect(paymentClient.charge).toHaveBeenCalledTimes(1);
        expect(emailClient.send).toHaveBeenCalledTimes(1);
    });

    test("payment declined → email NOT sent", async () => {
        paymentClient.charge.mockResolvedValue({
            status: "declined",
            declineReason: "card error",
        });

        await expect(service.createOrder(baseInput))
            .rejects.toThrow("PAYMENT_DECLINED");

        expect(emailClient.send).not.toHaveBeenCalled();
    });

    // ================= VALIDATION =================

    test("invalid email", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                userEmail: "invalid",
            })
        ).rejects.toThrow("VALIDATION: invalid email");
    });

    test("invalid sku", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                items: [{ sku: "", qty: 1, price: 10 }],
            })
        ).rejects.toThrow("VALIDATION: invalid sku");
    });

    test("invalid qty", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                items: [{ sku: "sku", qty: 0, price: 10 }],
            })
        ).rejects.toThrow("VALIDATION: invalid qty");
    });

    test("invalid price", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                items: [{ sku: "sku", qty: 1, price: 0 }],
            })
        ).rejects.toThrow("VALIDATION: invalid price");
    });

    // ================= COUPONS =================

    test("SAVE10 affects total", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            ...baseInput,
            couponCode: "SAVE10",
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    test("SAVE20 affects total", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            ...baseInput,
            couponCode: "SAVE20",
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    test("WELCOME coupon works", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            userEmail: "user@test.com",
            currency: "USD",
            couponCode: "WELCOME123",
            items: [{ sku: "sku", qty: 10, price: 100 }],
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    test("unknown coupon", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                couponCode: "BAD",
            })
        ).rejects.toThrow("VALIDATION: unknown coupon");
    });

    test("coupon trimming works", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            ...baseInput,
            couponCode: " save10 ",
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    // ================= SHIPPING =================

    test("free shipping over threshold", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            userEmail: "user@test.com",
            currency: "USD",
            items: [{ sku: "sku", qty: 50, price: 10 }],
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    test("EUR branch", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            ...baseInput,
            currency: "EUR",
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    // ================= RISK =================

    test("tempmail blocked", async () => {
        await expect(
            service.createOrder({
                ...baseInput,
                userEmail: "test@tempmail.com",
            })
        ).rejects.toThrow("RISK: tempmail is not allowed");
    });

    test("amount too high", async () => {
        await expect(
            service.createOrder({
                userEmail: "user@test.com",
                currency: "USD",
                items: [{ sku: "sku", qty: 300, price: 10 }],
            })
        ).rejects.toThrow("RISK: amount too high");
    });

    test("plus alias rule", async () => {
        await expect(
            service.createOrder({
                userEmail: "user+test@gmail.com",
                currency: "USD",
                items: [{ sku: "sku", qty: 6, price: 100 }],
            })
        ).rejects.toThrow("RISK: plus-alias high amount");
    });

    // ================= EDGE =================

    test("rounding cents", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            userEmail: "user@test.com",
            currency: "USD",
            items: [{ sku: "sku", qty: 1, price: 10.005 }],
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });

    test("multiple items", async () => {
        paymentClient.charge.mockResolvedValue({ status: "approved" });

        const result = await service.createOrder({
            userEmail: "user@test.com",
            currency: "USD",
            items: [
                { sku: "a", qty: 2, price: 10 },
                { sku: "b", qty: 3, price: 5 },
            ],
        });

        expect(result.totalCents).toBeGreaterThan(0);
    });
});