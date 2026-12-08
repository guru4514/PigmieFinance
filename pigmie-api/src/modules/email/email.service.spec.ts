import * as nodemailer from 'nodemailer';
import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('EmailService safety, escaping, and error propagation', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
    jest.mocked(nodemailer.createTransport).mockReset();
  });

  it('fails closed in production when SMTP_HOST is missing', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    delete process.env.SMTP_HOST;

    const service = new EmailService();
    await expect(
      service.sendLoanApproved('customer@example.test', 'LN-1', 'Customer'),
    ).resolves.toBe(false);
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('keeps mock delivery safe outside production when SMTP_HOST is missing', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.APP_ENV;
    delete process.env.SMTP_HOST;

    const service = new EmailService();
    await expect(
      service.sendLoanApproved('customer@example.test', 'LN-1', 'Customer'),
    ).resolves.toBe(true);
  });

  it('configures SMTP timeouts and re-throws transport errors to callers', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.SMTP_HOST = 'smtp.example.test';
    const sendMail = jest
      .fn()
      .mockRejectedValueOnce(new Error('SMTP connection timed out'));
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as unknown as nodemailer.Transporter);

    const service = new EmailService();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.example.test',
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      }),
    );

    await expect(
      service.sendPaymentConfirmation(
        'customer@example.test',
        '500',
        'RCPT-1',
        'Customer',
      ),
    ).rejects.toThrow('SMTP connection timed out');
  });

  it('escapes HTML variables across templates and uses customer-facing loan approval copy', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.SMTP_HOST = 'smtp.example.test';
    const sendMail = jest
      .fn<Promise<void>, [{ html: string; subject: string }]>()
      .mockResolvedValue(undefined);
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as unknown as nodemailer.Transporter);

    const service = new EmailService();
    await expect(
      service.sendLoanApproved(
        'customer@example.test',
        'LN-<1>\r\nBcc:evil@example.test',
        'Asha <script>alert(1)</script> & Co',
      ),
    ).resolves.toBe(true);

    const call = sendMail.mock.calls[0]?.[0];
    expect(call?.subject).not.toMatch(/[\r\n]/);
    expect(call?.html).toContain(
      'Dear Asha &lt;script&gt;alert(1)&lt;/script&gt; &amp; Co,',
    );
    expect(call?.html).toContain('LN-&lt;1&gt;');
    expect(call?.html).not.toContain('<script>');
    expect(call?.html).not.toContain(
      'Please proceed with the disbursement process at your earliest convenience',
    );

    await service.sendWelcome(
      'admin@example.test',
      'Org <img src=x onerror=1>',
    );
    const welcomeCall = sendMail.mock.calls[1]?.[0];
    expect(welcomeCall?.html).toContain('Org &lt;img src=x onerror=1&gt;');
    expect(welcomeCall?.html).not.toContain('<img');
  });
});
