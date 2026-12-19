import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import Handlebars from 'handlebars';
import { PaymentsService } from 'src/payments/payments.service';
import { PaymentsController } from 'src/payments/payments.controller';
import { PaymentsGateway } from 'src/payments/payments.gateway';
import { MailService } from 'src/mail/mail.service';
import {
  PaymentBillingCycle,
  PaymentStatus,
} from 'src/payments/entities/payment-order.entity';
import { PremiumPlan } from 'src/users/entities/user.entity';
import { Role } from 'src/decorator/customize';

describe('Payments Module Unit Tests (Service, Controller, Gateway, Mail & VAT)', () => {
  const hrPkgId = '11111111-1111-4111-8111-111111111111';
  const candPkgId = '11111111-1111-4111-8111-222222222222';
  const hrUserId = '22222222-2222-4222-8222-222222222222';
  const candUserId = '22222222-2222-4222-8222-333333333333';
  const companyId = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((() => ({ unref: jest.fn() })) as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function createPaymentsHarness(
    envOverrides: Record<string, string> = {},
    options: { initialOrders?: any[]; hasCompanyOnHr?: boolean } = {},
  ) {
    const env: Record<string, string> = {
      PAYOS_API_KEY: 'your_payos_api_key',
      PAYOS_CLIENT_ID: 'your_payos_client_id',
      PAYOS_CHECKSUM_KEY: 'your_payos_checksum_key',
      URL_FRONTEND: 'http://localhost:5173',
      PORT: '8000',
      NODE_ENV: 'development',
      ...envOverrides,
    };

    const savedOrders: any[] = [...(options.initialOrders || [])];
    const hrUserRecord: any = {
      _id: hrUserId,
      email: 'hr@talentpulse.vn',
      name: 'Minh HR',
      address: 'Ha Noi',
      role: Role.HR,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null,
      company:
        options.hasCompanyOnHr === false
          ? undefined
          : { _id: companyId, name: 'TalentPulse Corp' },
      registrationCompany: {
        name: 'TalentPulse Reg Corp',
        taxCode: '0101234567',
        scale: '50-100',
      },
    };
    const candUserRecord: any = {
      _id: candUserId,
      email: 'cand@talentpulse.vn',
      name: 'Lan Candidate',
      role: Role.USER,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null,
    };
    const usersById: Record<string, any> = {
      [hrUserId]: hrUserRecord,
      [candUserId]: candUserRecord,
    };

    const packagesList: any[] = [
      {
        _id: hrPkgId,
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.ANNUAL,
        price: 2390000,
        originalPrice: 3588000,
        durationDays: 365,
        isActive: true,
        isDeleted: false,
      },
      {
        _id: candPkgId,
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
        price: 49000,
        originalPrice: 49000,
        durationDays: 30,
        isActive: true,
        isDeleted: false,
      },
    ];

    let idSeq = 1;
    const paymentOrderRepo: any = {
      findOne: jest.fn(async ({ where }: any) => {
        if (where?.orderCode !== undefined) {
          const found = savedOrders.find(
            (o) =>
              o.orderCode === where.orderCode &&
              (!where.userId || o.userId === where.userId),
          );
          if (!found) return null;
          return { ...found, user: usersById[found.userId] };
        }
        return null;
      }),
      find: jest.fn(async ({ where }: any) =>
        savedOrders.filter(
          (o) =>
            (!where?.userId || o.userId === where.userId) &&
            (!where?.status || o.status === where.status),
        ),
      ),
      create: jest.fn((payload: any) => ({
        _id: `order-uuid-${idSeq++}`,
        ...payload,
      })),
      save: jest.fn(async (entity: any) => {
        savedOrders.push(entity);
        return entity;
      }),
      update: jest.fn(async (id: string, patch: any) => {
        const target = savedOrders.find((o) => o._id === id);
        if (target) Object.assign(target, patch);
        return { affected: target ? 1 : 0 };
      }),
    };

    const userRepo: any = {
      findOne: jest.fn(async ({ where }: any) => usersById[where?._id] || null),
      update: jest.fn(async (id: string, patch: any) => {
        if (usersById[id]) Object.assign(usersById[id], patch);
        return { affected: 1 };
      }),
    };

    const packageRepo: any = {
      find: jest.fn(async ({ where }: any) =>
        packagesList.filter(
          (p) =>
            (!where?._id || p._id === where._id) &&
            (!where?.planType || p.planType === where.planType) &&
            (!where?.billingCycle || p.billingCycle === where.billingCycle),
        ),
      ),
    };

    const companyRepo: any = {
      findOne: jest.fn(async ({ where }: any) =>
        where?._id === companyId
          ? {
              _id: companyId,
              name: 'TalentPulse JSC',
              taxCode: '0109998887',
              address: '72 Le Thanh Ton, Q1, TP.HCM',
            }
          : null,
      ),
      update: jest.fn(async () => ({ affected: 1 })),
    };

    const txOrderQb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn((patch: any) => {
        txOrderQb._patch = patch;
        return txOrderQb;
      }),
      where: jest.fn((_sql: string, params: any) => {
        txOrderQb._params = params;
        return txOrderQb;
      }),
      execute: jest.fn(async () => {
        const order = savedOrders.find(
          (o) =>
            o.orderCode === txOrderQb._params.orderCode &&
            o.status === txOrderQb._params.status,
        );
        if (!order) return { affected: 0 };
        Object.assign(order, txOrderQb._patch);
        return { affected: 1 };
      }),
      _patch: {} as any,
      _params: {} as any,
    };

    const dataSource: any = {
      transaction: jest.fn(async (cb: (manager: any) => Promise<void>) => {
        const manager = {
          getRepository: jest.fn((entity: any) => {
            if (entity?.name === 'PaymentOrder') {
              return { createQueryBuilder: () => txOrderQb };
            }
            if (entity?.name === 'User') return userRepo;
            if (entity?.name === 'PremiumPackage') return packageRepo;
            if (entity?.name === 'Company') return companyRepo;
            return {};
          }),
        };
        await cb(manager);
      }),
    };

    const mailQueue: any = { add: jest.fn(async () => ({ id: 'job-1' })) };
    const mailService: any = {
      sendPremiumSuccessEmail: jest.fn(async () => undefined),
    };
    const redisService: any = {
      setValue: jest.fn(async () => undefined),
      deleteValue: jest.fn(async () => undefined),
    };
    const paymentsGateway: any = {
      emitPaymentStatusChanged: jest.fn(),
    };
    const configService: any = {
      get: jest.fn((key: string, fallback?: any) =>
        key in env ? env[key] : fallback,
      ),
    };

    const service = new PaymentsService(
      paymentOrderRepo,
      userRepo,
      packageRepo,
      companyRepo,
      {} as any,
      redisService,
      paymentsGateway,
      configService,
      dataSource,
      mailQueue,
      mailService,
    );

    return {
      service,
      savedOrders,
      companyRepo,
      mailQueue,
      mailService,
      redisService,
      paymentsGateway,
      hrUserRecord,
      candUserRecord,
    };
  }

  describe('VAT Defaults & Validation', () => {
    it('loads HR company defaults from Company entity first, then falls back to registrationCompany', async () => {
      const withCompany = createPaymentsHarness({}, { hasCompanyOnHr: true });
      await expect(
        withCompany.service.getVatDefaults(hrUserId),
      ).resolves.toEqual({
        companyName: 'TalentPulse JSC',
        taxCode: '0109998887',
        address: '72 Le Thanh Ton, Q1, TP.HCM',
      });

      const fallbackOnly = createPaymentsHarness({}, { hasCompanyOnHr: false });
      await expect(
        fallbackOnly.service.getVatDefaults(hrUserId),
      ).resolves.toEqual({
        companyName: 'TalentPulse Reg Corp',
        taxCode: '0101234567',
        address: 'Ha Noi',
      });
    });

    it('rejects VAT request with missing fields or malformed tax code', async () => {
      const { service } = createPaymentsHarness();

      await expect(
        service.createPaymentOrder(hrUserId, {
          packageId: hrPkgId,
          planType: PremiumPlan.HR_PREMIUM,
          billingCycle: PaymentBillingCycle.ANNUAL,
          vatInvoiceRequested: true,
          vatCompanyName: '   ',
          vatTaxCode: '0101234567',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createPaymentOrder(hrUserId, {
          packageId: hrPkgId,
          planType: PremiumPlan.HR_PREMIUM,
          billingCycle: PaymentBillingCycle.ANNUAL,
          vatInvoiceRequested: true,
          vatCompanyName: 'Cong ty ABC',
          vatTaxCode: '12345',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces role/package rules and cancels prior pending order on new creation', async () => {
      const oldPending = {
        _id: 'old-pending-id',
        userId: candUserId,
        orderCode: 100000001,
        status: PaymentStatus.PENDING,
        amount: 49000,
      };
      const { service, savedOrders } = createPaymentsHarness(
        {},
        { initialOrders: [oldPending] },
      );

      await expect(
        service.createPaymentOrder(candUserId, {
          packageId: hrPkgId,
          planType: PremiumPlan.HR_PREMIUM,
          billingCycle: PaymentBillingCycle.ANNUAL,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createPaymentOrder(hrUserId, {
          packageId: candPkgId,
          planType: PremiumPlan.CANDIDATE_PREMIUM,
          billingCycle: PaymentBillingCycle.MONTHLY,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createPaymentOrder(candUserId, {
          packageId: 'not-a-uuid',
          planType: PremiumPlan.CANDIDATE_PREMIUM,
          billingCycle: PaymentBillingCycle.MONTHLY,
        }),
      ).rejects.toThrow(BadRequestException);

      const created = await service.createPaymentOrder(candUserId, {
        packageId: candPkgId,
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
        vatInvoiceRequested: false,
        vatCompanyName: 'ShouldBeCleared',
      });

      expect(oldPending.status).toBe(PaymentStatus.CANCELLED);
      expect(savedOrders[1]).toMatchObject({
        orderCode: created.orderCode,
        vatInvoiceRequested: false,
        vatCompanyName: null,
        vatTaxCode: null,
        vatAddress: null,
      });
    });
  });

  describe('Mock Checkout, Real PayOS Webhook, Role Redirects & Fallback Email', () => {
    it('uses the public frontend origin for PayOS return and cancel URLs', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            checkoutUrl: 'https://pay.payos.vn/checkout/test',
            paymentLinkId: 'payment-link-1',
          },
        }),
      } as Response);
      const { service } = createPaymentsHarness({
        PAYOS_API_KEY: 'live-api-key',
        PAYOS_CLIENT_ID: 'live-client-id',
        PAYOS_CHECKSUM_KEY: 'live-checksum-key',
        URL_FRONTEND: 'https://talentpulse.dynamis-t100.io.vn/',
      });

      const created = await service.createPaymentOrder(candUserId, {
        packageId: candPkgId,
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
      });

      const requestBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
      const callbackUrl = `https://talentpulse.dynamis-t100.io.vn/api/v1/payments/verify/${created.orderCode}`;
      expect(requestBody.returnUrl).toBe(callbackUrl);
      expect(requestBody.cancelUrl).toBe(callbackUrl);
    });

    it('saves VAT fields on createPaymentOrder and forwards them to mail-queue on mock confirmation', async () => {
      const {
        service,
        savedOrders,
        companyRepo,
        mailQueue,
        paymentsGateway,
        hrUserRecord,
      } = createPaymentsHarness();

      const created = await service.createPaymentOrder(hrUserId, {
        packageId: hrPkgId,
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.ANNUAL,
        vatInvoiceRequested: true,
        vatCompanyName: '  CONG TY TNHH TALENTPULSE  ',
        vatTaxCode: '0101234567-001',
        vatAddress: '  Tang 12 Keangnam, Ha Noi  ',
      });

      expect(created.checkoutUrl).toContain(
        `/payment/verify/${created.orderCode}?mock=true`,
      );
      expect(savedOrders[0]).toMatchObject({
        vatInvoiceRequested: true,
        vatCompanyName: 'CONG TY TNHH TALENTPULSE',
        vatTaxCode: '0101234567-001',
        vatAddress: 'Tang 12 Keangnam, Ha Noi',
      });

      const mockResult = await service.confirmMockPayment(
        created.orderCode,
        hrUserId,
        'success',
      );
      expect(mockResult.status).toBe(PaymentStatus.PAID);
      expect(mockResult.redirectPath).toBe('/dashboard?tab=payments');
      expect(hrUserRecord.isPremium).toBe(true);
      expect(companyRepo.update).toHaveBeenCalledWith(
        companyId,
        expect.objectContaining({ isPremium: true }),
      );
      expect(paymentsGateway.emitPaymentStatusChanged).toHaveBeenCalledWith(
        hrUserId,
        expect.objectContaining({ status: PaymentStatus.PAID }),
      );
      expect(mailQueue.add).toHaveBeenCalledWith(
        'send-premium-success-email',
        expect.objectContaining({
          userEmail: 'hr@talentpulse.vn',
          userRole: Role.HR,
          orderCode: created.orderCode,
          vatInvoiceRequested: true,
          vatCompanyName: 'CONG TY TNHH TALENTPULSE',
          vatTaxCode: '0101234567-001',
          vatAddress: 'Tang 12 Keangnam, Ha Noi',
        }),
        expect.any(Object),
      );
    });

    it('cancels pending mock order when outcome=cancelled', async () => {
      const { service, savedOrders, paymentsGateway } = createPaymentsHarness();
      const created = await service.createPaymentOrder(candUserId, {
        packageId: candPkgId,
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
      });

      const res = await service.confirmMockPayment(
        created.orderCode,
        candUserId,
        'cancelled',
      );
      expect(res.status).toBe(PaymentStatus.CANCELLED);
      expect(res.redirectPath).toBe('/payment-history');
      expect(savedOrders[0].status).toBe(PaymentStatus.CANCELLED);
      expect(paymentsGateway.emitPaymentStatusChanged).toHaveBeenCalledWith(
        candUserId,
        expect.objectContaining({ status: PaymentStatus.CANCELLED }),
      );
    });

    it('forbids confirmMockPayment when real PayOS credentials are configured and verifies HMAC webhook', async () => {
      const checksumKey = 'test_checksum_secret';
      const order = {
        _id: 'ord-hmac-1',
        userId: hrUserId,
        packageId: hrPkgId,
        orderCode: 555666777,
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.ANNUAL,
        durationDays: 365,
        amount: 2390000,
        status: PaymentStatus.PENDING,
        expiresAt: new Date(Date.now() + 600_000),
        vatInvoiceRequested: true,
        vatCompanyName: 'Công ty XYZ',
        vatTaxCode: '0312345678',
        vatAddress: 'TP.HCM',
      };

      const { service, savedOrders, mailQueue } = createPaymentsHarness(
        {
          PAYOS_API_KEY: 'live-api-key',
          PAYOS_CLIENT_ID: 'live-client-id',
          PAYOS_CHECKSUM_KEY: checksumKey,
        },
        { initialOrders: [order] },
      );

      await expect(
        service.confirmMockPayment(555666777, hrUserId, 'success'),
      ).rejects.toThrow(ForbiddenException);

      // Invalid HMAC signature must be ignored
      await service.handleWebhook({
        signature: 'deadbeef',
        data: {
          orderCode: 555666777,
          amount: 2390000,
          status: 'PAID',
          code: '00',
        },
      });
      expect(savedOrders[0].status).toBe(PaymentStatus.PENDING);

      // Valid HMAC signature activates plan + sends VAT mail
      const webhookData = {
        amount: 2390000,
        code: '00',
        orderCode: 555666777,
        reference: 'FT-999',
        status: 'PAID',
      };
      const sortedStr = Object.keys(webhookData)
        .sort()
        .map((k) => `${k}=${(webhookData as any)[k]}`)
        .join('&');
      const validSig = crypto
        .createHmac('sha256', checksumKey)
        .update(sortedStr)
        .digest('hex');

      await service.handleWebhook({ signature: validSig, data: webhookData });
      expect(savedOrders[0].status).toBe(PaymentStatus.PAID);
      expect(mailQueue.add).toHaveBeenCalledTimes(1);

      // Idempotent duplicate webhook does not enqueue duplicate email
      await service.handleWebhook({ signature: validSig, data: webhookData });
      expect(mailQueue.add).toHaveBeenCalledTimes(1);
    });

    it('falls back to direct mailService delivery when Redis workers are disabled', async () => {
      const prevRedis = process.env.REDIS_ENABLED;
      process.env.REDIS_ENABLED = 'false';
      try {
        const order = {
          _id: 'ord-direct-mail',
          userId: candUserId,
          packageId: candPkgId,
          orderCode: 777888999,
          planType: PremiumPlan.CANDIDATE_PREMIUM,
          billingCycle: PaymentBillingCycle.MONTHLY,
          durationDays: 30,
          amount: 49000,
          status: PaymentStatus.PENDING,
          expiresAt: new Date(Date.now() + 600_000),
          vatInvoiceRequested: true,
          vatCompanyName: 'Cong ty Direct',
          vatTaxCode: '0107778889',
          vatAddress: null,
        };
        const { service, mailQueue, mailService } = createPaymentsHarness(
          {},
          { initialOrders: [order] },
        );

        await service.handleWebhook({
          data: {
            orderCode: 777888999,
            amount: 49000,
            status: 'PAID',
            code: '00',
          },
        });

        expect(mailQueue.add).not.toHaveBeenCalled();
        expect(mailService.sendPremiumSuccessEmail).toHaveBeenCalledWith(
          expect.objectContaining({
            orderCode: 777888999,
            userRole: Role.USER,
            vatInvoiceRequested: true,
            vatCompanyName: 'Cong ty Direct',
            vatTaxCode: '0107778889',
          }),
        );
      } finally {
        if (prevRedis === undefined) delete process.env.REDIS_ENABLED;
        else process.env.REDIS_ENABLED = prevRedis;
      }
    });

    it('returns role-aware redirect URLs on verifyPaymentOrder and expires overdue pending orders', async () => {
      const overdueOrder = {
        _id: 'ord-expired',
        userId: hrUserId,
        orderCode: 333444555,
        status: PaymentStatus.PENDING,
        expiresAt: new Date(Date.now() - 60_000),
      };
      const paidCandOrder = {
        _id: 'ord-cand-paid',
        userId: candUserId,
        orderCode: 444555666,
        status: PaymentStatus.PAID,
        expiresAt: new Date(Date.now() + 60_000),
      };

      const { service, savedOrders } = createPaymentsHarness(
        {},
        { initialOrders: [overdueOrder, paidCandOrder] },
      );

      const hrVerify = await service.verifyPaymentOrder(333444555);
      expect(savedOrders[0].status).toBe(PaymentStatus.EXPIRED);
      expect(hrVerify.redirectUrl).toBe(
        'http://localhost:5173/dashboard?tab=payments&orderCode=333444555&status=expired',
      );

      const candVerify = await service.verifyPaymentOrder(444555666);
      expect(candVerify.redirectUrl).toBe(
        'http://localhost:5173/payment-history?orderCode=444555666&status=paid&openInvoice=true',
      );

      await expect(
        service.getOrderStatusForUser(999999999, hrUserId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('PaymentsController & PaymentsGateway', () => {
    it('routes controller user endpoints and verify fallback redirect properly', async () => {
      const mockService: any = {
        getPublicPackages: jest.fn(async () => []),
        getVatDefaults: jest.fn(async () => ({
          companyName: 'A',
          taxCode: '0101234567',
          address: 'HN',
        })),
        createPaymentOrder: jest.fn(async () => ({ orderCode: 123 })),
        getOrderStatusForUser: jest.fn(async () => ({
          order: { orderCode: 123, status: PaymentStatus.PAID },
          redirectPath: '/payment-history',
        })),
        confirmMockPayment: jest.fn(async () => ({
          status: PaymentStatus.PAID,
        })),
        verifyPaymentOrder: jest
          .fn()
          .mockResolvedValueOnce({
            redirectUrl:
              'http://localhost:5173/dashboard?tab=payments&orderCode=123&status=paid',
          })
          .mockRejectedValueOnce(new Error('not found')),
        handleWebhook: jest.fn(async () => undefined),
        getPaymentHistory: jest.fn(async () => []),
        cancelPaymentOrder: jest.fn(async () => undefined),
        expireSpecificOrder: jest.fn(async () => ({
          status: PaymentStatus.EXPIRED,
        })),
      };

      const controller = new PaymentsController(mockService);
      const user: any = { _id: hrUserId };

      await controller.getVatDefaults(user);
      expect(mockService.getVatDefaults).toHaveBeenCalledWith(hrUserId);

      await controller.getOrderStatus(user, 123);
      expect(mockService.getOrderStatusForUser).toHaveBeenCalledWith(
        123,
        hrUserId,
      );

      await controller.confirmMockPayment(user, 123, { outcome: 'cancelled' });
      expect(mockService.confirmMockPayment).toHaveBeenCalledWith(
        123,
        hrUserId,
        'cancelled',
      );

      const res1: any = { redirect: jest.fn() };
      await controller.verifyPaymentOrder(123, res1);
      expect(res1.redirect).toHaveBeenCalledWith(
        'http://localhost:5173/dashboard?tab=payments&orderCode=123&status=paid',
      );

      const res2: any = { redirect: jest.fn() };
      await controller.verifyPaymentOrder(999, res2);
      expect(res2.redirect).toHaveBeenCalledWith(
        expect.stringContaining('/payment-history?orderCode=999&status=failed'),
      );
    });

    it('joins user room and broadcasts payment:status-changed on PaymentsGateway', () => {
      const gateway = new PaymentsGateway();
      const emit = jest.fn();
      gateway.server = { to: jest.fn(() => ({ emit })) } as any;

      const socket: any = { id: 'sock-1', join: jest.fn() };
      expect(gateway.handleJoinRoom(socket, { userId: hrUserId })).toEqual({
        event: 'joined',
        room: `user:${hrUserId}`,
      });
      expect(socket.join).toHaveBeenCalledWith(`user:${hrUserId}`);

      gateway.emitPaymentStatusChanged(hrUserId, {
        orderCode: 123456789,
        status: PaymentStatus.PAID,
        amount: 2390000,
      });
      expect(gateway.server.to).toHaveBeenCalledWith(`user:${hrUserId}`);
      expect(emit).toHaveBeenCalledWith(
        'payment:status-changed',
        expect.objectContaining({
          orderCode: 123456789,
          status: PaymentStatus.PAID,
        }),
      );
    });
  });

  describe('MailService & premium-success.hbs Strict Handlebars Rendering', () => {
    it('renders VAT block when vatInvoiceRequested=true and omits it when false', async () => {
      const sendMail = jest.fn(async () => undefined);
      const mailService = new MailService(
        { sendMail } as any,
        {} as any,
        {} as any,
      );

      const hbsSource = fs.readFileSync(
        path.resolve(__dirname, '../src/mail/templates/premium-success.hbs'),
        'utf8',
      );
      const compile = Handlebars.compile(hbsSource, { strict: true });

      await mailService.sendPremiumSuccessEmail({
        userEmail: 'hr@talentpulse.vn',
        userName: 'Minh HR',
        userRole: Role.HR,
        orderCode: 987654321,
        planType: 'HR_PREMIUM',
        billingCycle: 'annual',
        durationDays: 365,
        amount: 2390000,
        expiryDate: '02/12/2027',
        paidAt: '2026-12-02T05:30:00.000Z',
        transactionReference: 'MOCK-987654321',
        vatInvoiceRequested: true,
        vatCompanyName: 'CONG TY TNHH TALENTPULSE',
        vatTaxCode: '0101234567',
        vatAddress: 'Ha Noi',
      });

      const vatCall = (sendMail.mock.calls[0] as any)[0];
      expect(vatCall.subject).toContain('Hóa đơn VAT (#987654321)');
      expect(vatCall.context.invoiceUrl).toContain(
        '/dashboard?tab=payments&orderCode=987654321&openInvoice=true',
      );
      const vatHtml = compile(vatCall.context);
      expect(vatHtml).toContain('Thông tin hóa đơn tài chính VAT');
      expect(vatHtml).toContain('CONG TY TNHH TALENTPULSE');
      expect(vatHtml).toContain('0101234567');
      expect(vatHtml).toContain('Ha Noi');

      await mailService.sendPremiumSuccessEmail({
        userEmail: 'cand@talentpulse.vn',
        userName: 'Lan Candidate',
        userRole: Role.USER,
        orderCode: 111222333,
        planType: 'CANDIDATE_PREMIUM',
        billingCycle: 'monthly',
        durationDays: 30,
        amount: 49000,
        expiryDate: '02/01/2027',
        vatInvoiceRequested: false,
      });

      const plainCall = (sendMail.mock.calls[1] as any)[0];
      expect(plainCall.subject).not.toContain('Hóa đơn VAT');
      expect(plainCall.context.invoiceUrl).toContain(
        '/payment-history?orderCode=111222333&openInvoice=true',
      );
      const plainHtml = compile(plainCall.context);
      expect(plainHtml).not.toContain('Thông tin hóa đơn tài chính VAT');
      expect(plainHtml).toContain('#111222333');
    });
  });
});
