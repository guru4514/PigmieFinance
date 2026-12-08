import { BadRequestException } from '@nestjs/common';
import { SmsService } from './sms.service';

describe('SmsService production safety and provider behavior', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('fails closed in production outside staging when provider is unconfigured or console', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    delete process.env.SMS_PROVIDER;
    await expect(
      new SmsService().sendSMS('9876543210', 'Synthetic'),
    ).resolves.toBe(false);

    process.env.SMS_PROVIDER = 'console';
    await expect(
      new SmsService().sendSMS('9876543210', 'Synthetic'),
    ).resolves.toBe(false);
  });

  it('allows console mock delivery in non-production environments', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.APP_ENV;
    process.env.SMS_PROVIDER = 'console';
    await expect(
      new SmsService().sendSMS('9876543210', 'Synthetic'),
    ).resolves.toBe(true);
  });

  it('suppresses even configured providers in staging', async () => {
    process.env.NODE_ENV = 'production';
    process.env.APP_ENV = 'staging';
    process.env.SMS_PROVIDER = 'msg91';
    process.env.SMS_API_KEY = 'synthetic-key';
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await expect(
      new SmsService().sendSMS('9876543210', 'Synthetic'),
    ).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('passes AbortSignal timeout and normalizes E.164 vs domestic numbers for MSG91', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.SMS_PROVIDER = 'msg91';
    process.env.SMS_API_KEY = 'synthetic-key';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as Response);

    await expect(
      new SmsService().sendSMS('+919876543210', 'Hello'),
    ).resolves.toBe(true);
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(
      typeof init?.body === 'string' ? init.body : '',
    ) as {
      country: string;
      sms: { to: string[] }[];
    };
    expect(body.country).toBe('0');
    expect(body.sms[0].to).toEqual(['919876543210']);
  });

  it('passes AbortSignal timeout and adds +91 for 10-digit domestic Twilio numbers', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.SMS_PROVIDER = 'twilio';
    process.env.TWILIO_SID = 'AC_SYNTHETIC';
    process.env.SMS_API_KEY = 'synthetic-token';
    process.env.TWILIO_NUMBER = '+15005550006';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as Response);

    await expect(new SmsService().sendSMS('9876543210', 'Hello')).resolves.toBe(
      true,
    );
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const params = new URLSearchParams(
      typeof init?.body === 'string' ? init.body : '',
    );
    expect(params.get('To')).toBe('+919876543210');
  });

  it('caps bulk SMS batches at 100 and processes recipients with bounded concurrency', async () => {
    const service = new SmsService();
    const tooMany = Array.from({ length: 101 }, (_, i) => ({
      phone: `9000000${String(i).padStart(3, '0')}`,
      message: 'Synthetic',
    }));
    await expect(service.sendBulkSMS(tooMany)).rejects.toThrow(
      BadRequestException,
    );

    let inFlight = 0;
    let maxInFlight = 0;
    jest.spyOn(service, 'sendSMS').mockImplementation(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight--;
      return true;
    });
    const batch = Array.from({ length: 12 }, (_, i) => ({
      phone: `9000000${String(i).padStart(3, '0')}`,
      message: 'Synthetic',
    }));
    await expect(service.sendBulkSMS(batch)).resolves.toEqual({
      success: true,
      count: 12,
      sent: 12,
      failed: 0,
    });
    expect(maxInFlight).toBeGreaterThan(1);
    expect(maxInFlight).toBeLessThanOrEqual(5);
  });
});
