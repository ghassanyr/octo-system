import type { FastifyInstance } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@octo/shared';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async (): Promise<HealthResponse> => {
    return healthResponseSchema.parse({
      status: 'ok',
      time: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });
}
