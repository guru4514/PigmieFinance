import { BadRequestException, Injectable, Logger } from '@nestjs/common';

const SMS_REQUEST_TIMEOUT_MS = 10_000;
const BULK_SMS_CONCURRENCY = 5;
const MAX_BULK_SMS_RECIPIENTS = 100;

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  private getProviderConfig() {
    return {
      provider: process.env.SMS_PROVIDER?.trim().toLowerCase() || 'console', // msg91, twilio, console
      apiKey: process.env.SMS_API_KEY,
      senderId: process.env.SMS_SENDER_ID || 'PIGMIE',
      twilioSid: process.env.TWILIO_SID, // specifically for Twilio
      twilioNumber: process.env.TWILIO_NUMBER,
    };
  }

  async sendSMS(phone: string, message: string): Promise<boolean> {
    if (process.env.APP_ENV === 'staging') return false;
    const config = this.getProviderConfig();

    if (!config.provider || config.provider === 'console') {
      if (process.env.NODE_ENV === 'production') {
        this.logger.error(
          'SMS provider is not configured for production delivery',
        );
        return false;
      }
      this.logger.log('Mock SMS delivery completed');
      return true;
    }

    try {
      if (config.provider === 'msg91') {
        return await this.sendViaMsg91(phone, message, config);
      } else if (config.provider === 'twilio') {
        return await this.sendViaTwilio(phone, message, config);
      } else {
        this.logger.warn(`Unsupported SMS provider: ${config.provider}`);
        return false;
      }
    } catch {
      this.logger.error('SMS delivery failed');
      return false;
    }
  }

  async sendBulkSMS(recipients: { phone: string; message: string }[]) {
    if (recipients.length > MAX_BULK_SMS_RECIPIENTS) {
      throw new BadRequestException(
        `Bulk SMS supports at most ${MAX_BULK_SMS_RECIPIENTS} recipients per batch`,
      );
    }
    let sent = 0;
    let nextIndex = 0;
    const workerCount = Math.min(BULK_SMS_CONCURRENCY, recipients.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIndex < recipients.length) {
          const currentIndex = nextIndex++;
          const recipient = recipients[currentIndex];
          if (await this.sendSMS(recipient.phone, recipient.message)) {
            sent++;
          }
        }
      }),
    );
    return {
      success: sent === recipients.length,
      count: recipients.length,
      sent,
      failed: recipients.length - sent,
    };
  }

  private async sendViaMsg91(
    phone: string,
    message: string,
    config: ReturnType<SmsService['getProviderConfig']>,
  ): Promise<boolean> {
    if (!config.apiKey) throw new Error('MSG91 API key is missing');

    const isE164 = phone.startsWith('+');
    const normalizedPhone = isE164 ? phone.slice(1) : phone;
    const country = isE164 ? '0' : '91';

    // Basic MSG91 Implementation
    const url = 'https://api.msg91.com/api/v5/sendsms';
    const payload = {
      sender: config.senderId,
      route: '4', // transactional
      country,
      sms: [{ message, to: [normalizedPhone] }],
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        authkey: config.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SMS_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(
        `MSG91 returned ${response.status} ${response.statusText}`,
      );
    }

    return true;
  }

  private async sendViaTwilio(
    phone: string,
    message: string,
    config: ReturnType<SmsService['getProviderConfig']>,
  ): Promise<boolean> {
    if (!config.twilioSid || !config.apiKey)
      throw new Error('Twilio credentials missing');

    const url = `https://api.twilio.com/2010-04-01/Accounts/${config.twilioSid}/Messages.json`;
    const normalizedTo = /^\d{10}$/.test(phone) ? `+91${phone}` : phone;

    const body = new URLSearchParams({
      To: normalizedTo,
      From: config.twilioNumber || config.senderId,
      Body: message,
    });

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.twilioSid}:${config.apiKey}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(SMS_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(
        `Twilio returned ${response.status} ${response.statusText}`,
      );
    }

    return true;
  }
}
