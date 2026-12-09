import {
  ApiGatewayManagementApiClient,
  DeleteConnectionCommand,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import type { ConnectionSender } from '../ws/store';

export interface ApiGatewaySenderOptions {
  /** https://{api-id}.execute-api.{region}.amazonaws.com/{stage} */
  endpoint: string;
  region?: string;
}

/**
 * Sends frames to browsers through the API Gateway Management API.
 * Note: this call goes to the PUBLIC execute-api endpoint, which is why the VPC has a
 * NAT gateway and no private "execute-api" interface endpoint (see docs/decisions.md).
 */
export class ApiGatewaySender implements ConnectionSender {
  private readonly client: ApiGatewayManagementApiClient;

  constructor(opts: ApiGatewaySenderOptions) {
    this.client = new ApiGatewayManagementApiClient({
      endpoint: opts.endpoint,
      region: opts.region,
    });
  }

  async send(connectionId: string, data: string): Promise<'ok' | 'gone'> {
    try {
      await this.client.send(
        new PostToConnectionCommand({ ConnectionId: connectionId, Data: Buffer.from(data) }),
      );
      return 'ok';
    } catch (err) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (e.name === 'GoneException' || e.$metadata?.httpStatusCode === 410) return 'gone';
      throw err;
    }
  }

  async close(connectionId: string): Promise<void> {
    try {
      await this.client.send(new DeleteConnectionCommand({ ConnectionId: connectionId }));
    } catch (err) {
      if ((err as { name?: string }).name !== 'GoneException') throw err;
    }
  }
}
