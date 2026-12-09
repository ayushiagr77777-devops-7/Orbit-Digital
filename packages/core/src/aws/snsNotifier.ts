import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import type { ProductRow } from '../domain';
import { log } from '../observability/logger';
import type { Notifier } from '../notifier';

/** Emails the team through an SNS topic when a product crosses its low-stock threshold. */
export function createSnsNotifier(opts: { topicArn: string; region?: string }): Notifier {
  const client = new SNSClient({ region: opts.region });
  return {
    async lowStock(p: ProductRow) {
      // SNS subjects must be plain ASCII on one line and at most 100 characters.
      const subject = `Orbit Digital low stock: ${p.name}`
        .replace(/[^\x20-\x7E]/g, '')
        .slice(0, 99);
      await client.send(
        new PublishCommand({
          TopicArn: opts.topicArn,
          Subject: subject,
          Message:
            `${p.name} (${p.sku}) is running low.\n` +
            `Units left: ${p.stock}\nAlert threshold: ${p.lowStockThreshold}\n` +
            `Restock it from the Warehouse screen.`,
        }),
      );
      log.info('low_stock_email_published', { sku: p.sku, stock: p.stock });
    },
  };
}
