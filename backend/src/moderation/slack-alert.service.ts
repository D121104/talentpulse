import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModerationAlertKind, ModerationSeverity } from './moderation.types';

export interface SlackModerationPayload {
  severity: ModerationSeverity;
  alertKind: ModerationAlertKind;
  title: string;
  targetName: string;
  riskScore: number;
  reasons: string[];
  targetId: string;
}

@Injectable()
export class SlackAlertService {
  private readonly logger = new Logger(SlackAlertService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendModerationAlert(payload: SlackModerationPayload): Promise<boolean> {
    if (payload.severity !== 'HIGH' && payload.severity !== 'CRITICAL') {
      return false;
    }

    const webhookUrl = this.configService.get<string>('SLACK_WEBHOOK_URL')?.trim();
    if (!webhookUrl) {
      return false;
    }

    const channel = this.configService.get<string>('SLACK_CHANNEL')?.trim();
    const username =
      this.configService.get<string>('SLACK_USERNAME')?.trim() ||
      'TalentPulse Moderation';

    const lines = [
      `*[${payload.severity}] ${payload.title}*`,
      `• Loại cảnh báo: \`${payload.alertKind}\` (Risk score: *${payload.riskScore}/100*)`,
      `• Đối tượng: ${payload.targetName} (\`${payload.targetId}\`)`,
      ...payload.reasons.slice(0, 3).map((r) => `• ${r}`),
    ];

    const body: Record<string, unknown> = {
      text: lines.join('\n'),
      username,
    };
    if (channel) {
      body.channel = channel;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(`Slack webhook returned HTTP ${response.status}`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(
        `Slack webhook delivery skipped/failed: ${(error as Error)?.message || error}`,
      );
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
}
